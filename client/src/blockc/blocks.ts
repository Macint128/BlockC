import type * as Core from "blockly/core";
import { isPspEnabled } from "../../../shared/blockc/extensions";

export const CATEGORY_COLORS = {
  변수: "#ff9f32",
  포인터: "#18b9c5",
  제어: "#ffbd26",
  연산: "#59bd57",
  함수: "#ff6680",
  입출력: "#9966ff",
  PSPDEV: "#eb426d",
} as const;
export type BlockCCategory = keyof typeof CATEGORY_COLORS;

export interface ReferenceField extends Core.FieldDropdown {
  refreshReference(): void;
}
const registered = new WeakSet<object>();

/** Supply Scratch's exports for the UI, or Blockly/core for a headless test. */
export function registerBlockC(
  B: Pick<
    typeof Core,
    "Blocks" | "FieldDropdown" | "FieldTextInput" | "FieldNumber"
  >
): void {
  if (registered.has(B.Blocks)) return;
  registered.add(B.Blocks);
  class DeclarationReference extends B.FieldDropdown implements ReferenceField {
    private declarationKind: "variable" | "pointer" | "any";
    constructor(kind: "variable" | "pointer" | "any") {
      super(function (this: Core.FieldDropdown) {
        const field = this as DeclarationReference;
        const workspace = field.getSourceBlock()?.workspace;
        const blocks =
          workspace
            ?.getAllBlocks(false)
            .filter(
              block =>
                block.isEnabled() &&
                (field.declarationKind === "pointer"
                  ? block.type === "c_pointer"
                  : field.declarationKind === "variable"
                    ? block.type === "c_declare"
                    : ["c_declare", "c_pointer"].includes(block.type))
            ) ?? [];
        const options: [string, string][] = [["변수 선택…", ""]];
        blocks.forEach(block =>
          options.push([
            String(block.getFieldValue("NAME") || "이름 없음"),
            block.id,
          ])
        );
        const selected = field.getValue();
        if (selected && !blocks.some(block => block.id === selected))
          options.push([`삭제된 참조 (${selected.slice(0, 8)})`, selected]);
        return options;
      });
      this.declarationKind = kind;
    }
    // A saved ID must survive load order, deletion, and a temporarily empty flyout.
    protected override doClassValidation_(value?: string): string | null {
      return typeof value === "string" ? value : null;
    }
    refreshReference(): void {
      this.getOptions(false);
      this.doValueUpdate_(this.getValue() ?? "");
      if (this.getSourceBlock()?.rendered) this.forceRerender();
    }
  }
  const types: [string, string][] = [
    ["정수 int", "int"],
    ["실수 float", "float"],
    ["문자 char", "char"],
  ];
  const statement = (
    type: string,
    category: BlockCCategory,
    build: (block: Core.Block) => void,
    end = false
  ) => {
    B.Blocks[type] = {
      init(this: Core.Block) {
        this.setColour(CATEGORY_COLORS[category]);
        this.setInputsInline(true);
        this.setPreviousStatement(true);
        if (!end) this.setNextStatement(true);
        build(this);
      },
    };
  };
  const reporter = (
    type: string,
    category: BlockCCategory,
    build: (block: Core.Block) => void,
    boolean = false
  ) => {
    B.Blocks[type] = {
      init(this: Core.Block) {
        this.setColour(CATEGORY_COLORS[category]);
        this.setInputsInline(true);
        this.setOutput(true);
        this.setOutputShape(boolean ? 1 : 2);
        build(this);
      },
    };
  };
  const ref = (kind: "variable" | "pointer" | "any"): Core.FieldDropdown =>
    new DeclarationReference(kind);
  B.Blocks.c_main = {
    init(this: Core.Block) {
      this.setColour(CATEGORY_COLORS.함수);
      this.hat = "cap";
      this.appendDummyInput()
        .appendField("프로그램 시작")
        .appendField("int main( )");
      this.appendStatementInput("BODY").appendField("실행");
      this.setTooltip(
        "C 프로그램의 시작점입니다. 명령 블록을 안쪽에 연결하세요."
      );
    },
  };
  B.Blocks.c_function = {
    init(this: Core.Block) {
      this.setColour(CATEGORY_COLORS.함수);
      this.hat = "cap";
      this.appendDummyInput()
        .appendField("함수")
        .appendField(new B.FieldTextInput("greet"), "NAME")
        .appendField("반환")
        .appendField(
          new B.FieldDropdown([...types, ["없음 void", "void"]]),
          "TYPE"
        );
      this.appendStatementInput("BODY").appendField("실행");
      this.setTooltip(
        "매개변수 없는 함수를 정의합니다. 함수 원형은 자동 생성됩니다."
      );
    },
  };
  statement("c_declare", "변수", block => {
    block
      .appendDummyInput()
      .appendField("변수")
      .appendField(new B.FieldTextInput("count"), "NAME")
      .appendField(new B.FieldDropdown(types), "TYPE");
    block.appendValueInput("VALUE").appendField("초깃값");
  });
  statement("c_pointer", "포인터", block => {
    block
      .appendDummyInput()
      .appendField("포인터")
      .appendField(new B.FieldTextInput("countPtr"), "NAME")
      .appendField(new B.FieldDropdown(types), "TYPE")
      .appendField("→")
      .appendField(ref("variable"), "SOURCE");
    block.setTooltip(
      "변수의 블록 ID를 참조합니다. 원본 이름을 바꿔도 연결은 유지됩니다. 원본은 같은 범위에서 먼저 선언되어야 합니다."
    );
  });
  reporter("c_read", "변수", block =>
    block.appendDummyInput().appendField("값").appendField(ref("any"), "REF")
  );
  reporter("c_address", "포인터", block =>
    block
      .appendDummyInput()
      .appendField("주소 &")
      .appendField(ref("variable"), "REF")
  );
  reporter("c_deref", "포인터", block =>
    block
      .appendDummyInput()
      .appendField("역참조 *")
      .appendField(ref("pointer"), "REF")
  );
  statement("c_assign", "변수", block => {
    block
      .appendDummyInput()
      .appendField(
        new B.FieldDropdown([
          ["변수", "VALUE"],
          ["역참조 *", "DEREF"],
        ]),
        "MODE"
      )
      .appendField(ref("any"), "REF");
    block.appendValueInput("VALUE").appendField("에 대입");
  });
  reporter("c_number", "연산", block =>
    block.appendDummyInput().appendField(new B.FieldNumber(0), "VALUE")
  );
  reporter("c_string", "연산", block =>
    block
      .appendDummyInput()
      .appendField("문자열")
      .appendField(new B.FieldTextInput("Hello!"), "TEXT")
  );
  reporter("c_arithmetic", "연산", block => {
    block.appendValueInput("A");
    block.appendDummyInput().appendField(
      new B.FieldDropdown([
        ["+", "+"],
        ["−", "-"],
        ["×", "*"],
        ["÷", "/"],
        ["나머지", "%"],
      ]),
      "OP"
    );
    block.appendValueInput("B");
  });
  reporter(
    "c_compare",
    "연산",
    block => {
      block.appendValueInput("A");
      block.appendDummyInput().appendField(
        new B.FieldDropdown([
          ["=", "=="],
          ["≠", "!="],
          ["<", "<"],
          ["≤", "<="],
          [">", ">"],
          ["≥", ">="],
        ]),
        "OP"
      );
      block.appendValueInput("B");
    },
    true
  );
  statement("c_print_text", "입출력", block =>
    block
      .appendDummyInput()
      .appendField("문자열 출력")
      .appendField(new B.FieldTextInput("Hello, BlockC!"), "TEXT")
  );
  statement("c_print_value", "입출력", block =>
    block.appendValueInput("VALUE").appendField("값 출력")
  );
  statement("c_if", "제어", block => {
    block.appendValueInput("CONDITION").appendField("만약");
    block.appendStatementInput("BODY").appendField("이면");
    block.appendStatementInput("ELSE").appendField("아니면");
  });
  statement("c_repeat", "제어", block => {
    block.appendValueInput("TIMES").appendField("반복 횟수");
    block.appendStatementInput("BODY").appendField("실행");
  });
  statement("c_while", "제어", block => {
    block.appendValueInput("CONDITION").appendField("동안 반복");
    block.appendStatementInput("BODY").appendField("실행");
  });
  statement(
    "c_return",
    "제어",
    block => block.appendValueInput("VALUE").appendField("반환 return"),
    true
  );
  statement("c_call", "함수", block =>
    block
      .appendDummyInput()
      .appendField("함수 실행")
      .appendField(new B.FieldTextInput("greet"), "NAME")
  );
  reporter("c_call_value", "함수", block =>
    block
      .appendDummyInput()
      .appendField("함수 반환값")
      .appendField(new B.FieldTextInput("greet"), "NAME")
  );
  B.Blocks.c_include = {
    init(this: Core.Block) {
      this.setColour(CATEGORY_COLORS.입출력);
      this.appendDummyInput()
        .appendField("헤더 포함")
        .appendField(
          new B.FieldDropdown([
            ["stdio.h", "stdio.h"],
            ["stdlib.h", "stdlib.h"],
            ["math.h", "math.h"],
            ["string.h", "string.h"],
          ]),
          "HEADER"
        );
    },
  };
  statement("c_psp_init", "PSPDEV", block =>
    block.appendDummyInput().appendField("PSP 디버그 화면 초기화")
  );
  statement("c_psp_print", "PSPDEV", block =>
    block
      .appendDummyInput()
      .appendField("PSP 화면 출력")
      .appendField(new B.FieldTextInput("Hello, PSP!"), "TEXT")
  );
  statement("c_psp_wait", "PSPDEV", block =>
    block.appendValueInput("SECONDS").appendField("PSP 대기 (초)")
  );
  statement("c_psp_exit", "PSPDEV", block =>
    block.appendDummyInput().appendField("PSP 종료")
  );
}

export function refreshReferences(workspace: Core.Workspace): void {
  for (const block of workspace.getAllBlocks(false))
    for (const name of ["SOURCE", "REF"]) {
      const field = block.getField(name) as ReferenceField | null;
      field?.refreshReference?.();
    }
}

export function createToolbox(
  enabledExtensions: readonly string[] = []
): Core.utils.toolbox.ToolboxInfo {
  const number = (value: number) => ({
    shadow: { type: "c_number", fields: { VALUE: value } },
  });
  const block = (
    type: string,
    inputs?: Record<string, unknown>,
    fields?: Record<string, string>
  ) => ({
    kind: "block",
    type,
    ...(inputs ? { inputs } : {}),
    ...(fields ? { fields } : {}),
  });
  const categories: [BlockCCategory, object[]][] = [
    [
      "변수",
      [
        block("c_declare", { VALUE: number(42) }),
        block("c_assign", { VALUE: number(0) }),
        block("c_read"),
      ],
    ],
    ["포인터", [block("c_pointer"), block("c_address"), block("c_deref")]],
    [
      "제어",
      [
        block("c_if", { CONDITION: number(1) }),
        block("c_repeat", { TIMES: number(10) }),
        block("c_while", { CONDITION: number(1) }),
        block("c_return", { VALUE: number(0) }),
      ],
    ],
    [
      "연산",
      [
        block("c_number"),
        block("c_arithmetic", { A: number(1), B: number(2) }),
        block("c_compare", { A: number(1), B: number(2) }),
        block("c_string"),
      ],
    ],
    [
      "함수",
      [
        block("c_main"),
        block("c_function"),
        block("c_call"),
        block("c_call_value"),
      ],
    ],
    [
      "입출력",
      [
        block("c_print_text"),
        block("c_print_value", { VALUE: number(42) }),
        block("c_include"),
      ],
    ],
  ];
  if (isPspEnabled(enabledExtensions))
    categories.push([
      "PSPDEV",
      [
        block("c_psp_init"),
        block("c_psp_print"),
        block("c_psp_wait", { SECONDS: number(1) }),
        block("c_psp_exit"),
      ],
    ]);
  return {
    kind: "categoryToolbox",
    contents: categories.map(([name, contents]) => ({
      kind: "category",
      name,
      colour: CATEGORY_COLORS[name],
      contents,
    })),
  } as Core.utils.toolbox.ToolboxInfo;
}
export const registerBlocks = registerBlockC;
