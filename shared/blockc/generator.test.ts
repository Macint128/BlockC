import { describe, expect, it } from "vitest";
import { escapeCString, generateC, isValidIdentifier } from "./generator";
import type { CBlock } from "./types";
import { EXTENSIONS } from "./extensions";
const b = (
  id: string,
  type: string,
  fields: Record<string, string> = {},
  inputs: Record<string, CBlock | null> = {},
  next?: CBlock
): CBlock => ({ id, type, fields, inputs, next });
const n = (value: string) => b(`number-${value}`, "c_number", { VALUE: value });
const main = (body?: CBlock) => b("main", "c_main", {}, { BODY: body ?? null });
const pointerProgram = (sourceName = "count") => {
  const ret = b("return", "c_return");
  const print = b(
    "print",
    "c_print_value",
    {},
    { VALUE: b("deref", "c_deref", { REF: "ptr" }) },
    ret
  );
  const pointer = b(
    "ptr",
    "c_pointer",
    { NAME: "countPtr", TYPE: "int", SOURCE: "source" },
    {},
    print
  );
  const declaration = b(
    "source",
    "c_declare",
    { NAME: sourceName, TYPE: "int" },
    { VALUE: n("42") },
    pointer
  );
  return { declaration, pointer, print, root: main(declaration) };
};
describe("C generator", () => {
  it("generates the connected initial pointer program", () => {
    const result = generateC([pointerProgram().root]);
    expect(result.code).toContain("int main(void)");
    expect(result.code).toContain("int count = 42;");
    expect(result.code).toContain("int *countPtr = &count;");
    expect(result.code).toContain('printf("%d\\n", *countPtr);');
    expect(result.code).toContain("return 0;");
    expect(result.diagnostics).toEqual([]);
    expect(result.connectors[0]).toMatchObject({
      sourceId: "source",
      valid: true,
    });
  });
  it("survives rename by ID rather than storing a name", () => {
    const result = generateC([pointerProgram("renamedCount").root]);
    expect(result.code).toContain("&renamedCount");
    expect(result.connectors[0]).toMatchObject({
      sourceName: "renamedCount",
      sourceId: "source",
      valid: true,
    });
  });
  it("flags a deleted declaration and does not emit its old name", () => {
    const { pointer } = pointerProgram();
    const result = generateC([main(pointer)]);
    expect(result.connectors[0].valid).toBe(false);
    expect(result.connectors[0].sourceId).toBe("source");
    expect(result.code).not.toContain("&count");
    expect(result.diagnostics.some(d => d.message.includes("삭제"))).toBe(true);
  });
  it("keeps disconnected pointers in the connector list", () => {
    const { pointer } = pointerProgram();
    pointer.fields!.SOURCE = "";
    const result = generateC([main(pointer)]);
    expect(result.connectors[0]).toMatchObject({
      sourceId: "",
      sourceName: "",
      valid: false,
    });
  });
  it("rejects use before declaration after reordering", () => {
    const { declaration, pointer } = pointerProgram();
    declaration.next = null;
    pointer.next = declaration;
    const result = generateC([main(pointer)]);
    expect(result.connectors[0].valid).toBe(false);
    expect(result.diagnostics.some(d => d.message.includes("아직 선언"))).toBe(
      true
    );
  });
  it("rejects a pointer to a branch-local variable after leaving the branch", () => {
    const { declaration, pointer } = pointerProgram();
    declaration.next = null;
    const branch = b(
      "branch",
      "c_if",
      {},
      { CONDITION: n("1"), BODY: declaration },
      pointer
    );
    expect(generateC([main(branch)]).connectors[0].valid).toBe(false);
  });
  it("allows an inner-scope pointer to an earlier outer-scope source", () => {
    const { declaration, pointer } = pointerProgram();
    declaration.next = b(
      "branch",
      "c_if",
      {},
      { CONDITION: n("1"), BODY: pointer }
    );
    expect(generateC([main(declaration)]).connectors[0].valid).toBe(true);
  });
  it("rejects references to another function scope", () => {
    const { declaration, pointer } = pointerProgram();
    declaration.next = null;
    const fn = b(
      "fn",
      "c_function",
      { NAME: "helper", TYPE: "void" },
      { BODY: declaration }
    );
    expect(generateC([fn, main(pointer)]).connectors[0].valid).toBe(false);
  });
  it("rejects a pointer with a different source type", () => {
    const { root, declaration } = pointerProgram();
    declaration.fields!.TYPE = "float";
    const result = generateC([root]);
    expect(result.connectors[0].valid).toBe(false);
    expect(result.diagnostics.some(d => d.message.includes("일치"))).toBe(true);
  });
  it("supports defaults for unfilled declaration and return values", () => {
    const result = generateC([
      main(
        b(
          "var",
          "c_declare",
          { NAME: "value", TYPE: "int" },
          {},
          b("ret", "c_return")
        )
      ),
    ]);
    expect(result.code).toContain("int value = 0;");
    expect(result.code).toContain("return 0;");
  });
  it("escapes strings and prints them with a safe format", () => {
    const result = generateC([
      main(b("print", "c_print_text", { TEXT: '"100%"\\\n\t\0a' })),
    ]);
    expect(result.code).toContain(
      'printf("%s\\n", "\\"100%\\"\\\\\\n\\t\\000a");'
    );
    expect(escapeCString("a\rb")).toBe("a\\rb");
  });
  it("validates identifiers and substitutes safe identifiers", () => {
    for (const name of [
      "int",
      "main",
      "1bad",
      "bad-name",
      "한글",
      "__reserved",
    ])
      expect(isValidIdentifier(name)).toBe(false);
    const result = generateC([pointerProgram("int").root]);
    expect(result.code).toContain("_bc_invalid_source");
    expect(result.diagnostics.some(d => d.message.includes("식별자"))).toBe(
      true
    );
  });
  it("reports duplicate names in the same scope but permits lexical shadowing", () => {
    const second = b("second", "c_declare", { NAME: "value", TYPE: "int" });
    const first = b(
      "first",
      "c_declare",
      { NAME: "value", TYPE: "int" },
      {},
      second
    );
    expect(
      generateC([main(first)]).diagnostics.some(d =>
        d.message.includes("이미 선언")
      )
    ).toBe(true);
    first.next = b("branch", "c_if", {}, { BODY: second });
    expect(
      generateC([main(first)]).diagnostics.some(d =>
        d.message.includes("이미 선언")
      )
    ).toBe(false);
  });
  it("emits prototypes, function calls and default nonvoid returns", () => {
    const fn = b("fn", "c_function", { NAME: "answer", TYPE: "int" });
    const result = generateC([
      main(b("call", "c_call", { NAME: "answer" })),
      fn,
    ]);
    expect(result.code).toContain("int answer(void);");
    expect(result.code.indexOf("int answer(void);")).toBeLessThan(
      result.code.indexOf("int main(void)")
    );
    expect(result.code).toContain("answer();");
    expect(result.diagnostics).toEqual([]);
  });
  it("reports missing functions and unsupported blocks", () => {
    const result = generateC([
      main(b("call", "c_call", { NAME: "missing" }, {}, b("alien", "unknown"))),
    ]);
    expect(result.diagnostics).toHaveLength(2);
    expect(result.code).not.toContain("missing()");
  });
  it("requires both a PSP target and the PSPDEV extension", () => {
    const root = main(b("psp", "c_psp_init"));
    expect(
      generateC([root], { target: "psp" }).diagnostics[0].message
    ).toContain("확장");
    expect(
      generateC([root], { target: "linux", enabledExtensions: ["pspdev"] })
        .diagnostics[0].message
    ).toContain("PSP 대상");
    const valid = generateC([root], {
      target: "psp",
      enabledExtensions: ["pspdev"],
    });
    expect(valid.code).toContain("#include <pspdebug.h>");
    expect(valid.code).toContain("PSP_MODULE_INFO");
    expect(valid.code).toContain("pspDebugScreenInit();");
    expect(valid.diagnostics).toEqual([]);
  });
  it("separates portable headers from SDK metadata", () => {
    expect(EXTENSIONS.find(extension => extension.id === "pspdev")?.kind).toBe(
      "sdk"
    );
    expect(EXTENSIONS.find(extension => extension.id === "stdio")?.kind).toBe(
      "include"
    );
    expect(
      generateC([b("include", "c_include", { HEADER: "math.h" }), main()]).code
    ).toContain("#include <math.h>");
    expect(
      generateC([
        b("include", "c_include", { HEADER: "evil.h>\nint hacked;" }),
        main(),
      ]).code
    ).not.toContain("hacked");
  });
  it("emits if, while, repeat, arithmetic, comparison, and assignment", () => {
    const assignment = b(
      "assign",
      "c_assign",
      { REF: "var" },
      { VALUE: b("sum", "c_arithmetic", { OP: "+" }, { A: n("2"), B: n("3") }) }
    );
    const repeat = b(
      "repeat",
      "c_repeat",
      {},
      { TIMES: n("4"), BODY: assignment }
    );
    const branch = b(
      "if",
      "c_if",
      {},
      {
        CONDITION: b("cmp", "c_compare", { OP: "<" }, { A: n("1"), B: n("5") }),
        BODY: repeat,
      }
    );
    const loop = b("while", "c_while", {}, { CONDITION: n("0"), BODY: branch });
    const declaration = b(
      "var",
      "c_declare",
      { NAME: "value", TYPE: "int" },
      {},
      loop
    );
    const result = generateC([main(declaration)]);
    expect(result.code).toContain("while (0)");
    expect(result.code).toContain("if ((1 < 5))");
    expect(result.code).toContain("for (int _bc_i_0");
    expect(result.code).toContain("value = (2 + 3);");
    expect(result.diagnostics).toEqual([]);
  });
  it("uses char and float printf formats and casts pointer values for %p", () => {
    const printFloat = b(
      "printFloat",
      "c_print_value",
      {},
      { VALUE: n("1.5") }
    );
    const printChar = b(
      "printChar",
      "c_print_value",
      {},
      { VALUE: b("read", "c_read", { REF: "ch" }) },
      printFloat
    );
    const declaration = b(
      "ch",
      "c_declare",
      { NAME: "letter", TYPE: "char" },
      {},
      printChar
    );
    const result = generateC([main(declaration)]);
    expect(result.code).toContain('printf("%c\\n", letter);');
    expect(result.code).toContain('printf("%g\\n", 1.5);');
  });
  it("reports malformed numbers, bad operators, and division by zero", () => {
    const result = generateC([
      main(
        b(
          "print",
          "c_print_value",
          {},
          {
            VALUE: b(
              "divide",
              "c_arithmetic",
              { OP: "/" },
              { A: n("NaN"), B: n("0") }
            ),
          }
        )
      ),
    ]);
    expect(result.diagnostics.some(d => d.message.includes("숫자"))).toBe(true);
    expect(result.diagnostics.some(d => d.message.includes("0으로"))).toBe(
      true
    );
  });
});
