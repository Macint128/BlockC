import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateC } from "./generator";
import type { CBlock } from "./types";
const compileAndRun = (roots: CBlock[]) => {
  const result = generateC(roots, { enabledExtensions: ["stdio"] });
  expect(result.diagnostics.filter(d => d.severity === "error")).toEqual([]);
  const directory = mkdtempSync(join(tmpdir(), "blockc-test-"));
  try {
    const source = join(directory, "main.c"),
      executable = join(directory, "main");
    writeFileSync(source, result.code);
    execFileSync(
      "cc",
      ["-std=c11", "-Wall", "-Wextra", "-Werror", source, "-o", executable],
      { timeout: 10000 }
    );
    return execFileSync(executable, [], { encoding: "utf8", timeout: 3000 });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};
const main = (body: CBlock): CBlock => ({
  id: "main",
  type: "c_main",
  inputs: { BODY: body },
});
describe("generated C compiled with the system C compiler", () => {
  it("prints 42 from an ID-connected pointer dereference", () => {
    expect(
      compileAndRun([
        main({
          id: "count",
          type: "c_declare",
          fields: { NAME: "count", TYPE: "int" },
          inputs: {
            VALUE: { id: "42", type: "c_number", fields: { VALUE: "42" } },
          },
          next: {
            id: "pointer",
            type: "c_pointer",
            fields: { NAME: "countPtr", TYPE: "int", SOURCE: "count" },
            next: {
              id: "print",
              type: "c_print_value",
              inputs: {
                VALUE: {
                  id: "deref",
                  type: "c_deref",
                  fields: { REF: "pointer" },
                },
              },
            },
          },
        }),
      ])
    ).toBe("42\n");
  });
  it("prints literal percent characters, quotes, backslashes, tabs and newlines safely", () => {
    const text = 'Hello, "100%" \\ BlockC!\t\n다음 줄';
    expect(
      compileAndRun([
        main({ id: "print", type: "c_print_text", fields: { TEXT: text } }),
      ])
    ).toBe(text + "\n");
  });
  it("compiles forward declarations and calls a function returning 7", () => {
    const fn: CBlock = {
      id: "function",
      type: "c_function",
      fields: { NAME: "answer", TYPE: "int" },
      inputs: {
        BODY: {
          id: "return",
          type: "c_return",
          inputs: {
            VALUE: { id: "seven", type: "c_number", fields: { VALUE: "7" } },
          },
        },
      },
    };
    expect(
      compileAndRun([
        main({
          id: "print",
          type: "c_print_value",
          inputs: {
            VALUE: {
              id: "call",
              type: "c_call_value",
              fields: { NAME: "answer" },
            },
          },
        }),
        fn,
      ])
    ).toBe("7\n");
  });
});
