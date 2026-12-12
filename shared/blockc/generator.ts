import { EXTENSIONS, extensionForHeader, isPspEnabled } from "./extensions";
import type {
  CBlock,
  CType,
  Diagnostic,
  GeneratorOptions,
  PointerConnector,
  WorkspaceSnapshot,
} from "./types";

export type CGenerationResult = Omit<WorkspaceSnapshot, "xml">;
const RESERVED = new Set(
  "auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while _Alignas _Alignof _Atomic _Bool _Complex _Generic _Imaginary _Noreturn _Static_assert _Thread_local NULL printf main".split(
    " "
  )
);
export function isValidIdentifier(name: string): boolean {
  return (
    /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) &&
    !/^(__|_[A-Z]|_bc_)/.test(name) &&
    !RESERVED.has(name)
  );
}
export function escapeCString(text: string): string {
  return text.replace(
    /[\\"\n\r\t\0\b\f\v]/g,
    character =>
      ({
        "\\": "\\\\",
        '"': '\\"',
        "\n": "\\n",
        "\r": "\\r",
        "\t": "\\t",
        "\0": "\\000",
        "\b": "\\b",
        "\f": "\\f",
        "\v": "\\v",
      })[character]!
  );
}
interface SymbolInfo {
  id: string;
  name: string;
  type: string;
  valid: boolean;
}
interface Expression {
  code: string;
  type: string;
}
interface Scope {
  symbols: Map<string, SymbolInfo>;
  names: Set<string>;
  parent?: Scope;
}
const numeric = (type: string) => ["int", "float", "char"].includes(type);
const field = (block: CBlock, key: string, fallback = "") =>
  block.fields?.[key] ?? fallback;
const child = (block: CBlock, key: string) => block.inputs?.[key] ?? null;
const indent = (level: number) => "    ".repeat(level);

/** Generates safe, readable C even while a partially assembled workspace has errors. */
export function generateC(
  roots: readonly CBlock[],
  options: GeneratorOptions = {}
): CGenerationResult {
  const diagnostics: Diagnostic[] = [];
  const inventory = new Map<string, CBlock>();
  const visited = new Set<string>();
  const processed = new Set<string>();
  const headers = new Set<string>();
  const connectors = new Map<string, PointerConnector>();
  const target = options.target ?? "linux";
  const enabled = options.enabledExtensions ?? [];
  for (const extension of EXTENSIONS)
    if (
      extension.kind === "include" &&
      enabled.includes(extension.id) &&
      extension.targets.includes(target)
    )
      extension.headers.forEach(header => headers.add(header));
  const error = (
    block: CBlock,
    message: string,
    severity: "error" | "warning" = "error"
  ) => {
    if (!diagnostics.some(d => d.blockId === block.id && d.message === message))
      diagnostics.push({ blockId: block.id, message, severity });
  };
  const scan = (block: CBlock | null | undefined) => {
    if (!block || visited.has(block.id)) return;
    visited.add(block.id);
    inventory.set(block.id, block);
    Object.values(block.inputs ?? {}).forEach(scan);
    scan(block.next);
  };
  roots.forEach(scan);
  const identifiers = new Map<string, string>();
  const nameOf = (block: CBlock): string => {
    if (identifiers.has(block.id)) return identifiers.get(block.id)!;
    const name = field(
      block,
      "NAME",
      block.type === "c_pointer" ? "ptr" : "value"
    );
    const valid = isValidIdentifier(name);
    if (!valid)
      error(
        block,
        `“${name}”은(는) 유효한 C 식별자가 아닙니다. 영문자 또는 밑줄로 시작하고 예약어와 예약된 밑줄 이름을 피하세요.`
      );
    const safe = valid
      ? name
      : `_bc_invalid_${block.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 16) || "name"}`;
    identifiers.set(block.id, safe);
    return safe;
  };
  const typeOf = (block: CBlock, allowVoid = false): CType => {
    const type = field(block, "TYPE", "int");
    if (["int", "float", "char", ...(allowVoid ? ["void"] : [])].includes(type))
      return type as CType;
    error(block, `지원하지 않는 C 자료형: ${type}`);
    return "int";
  };
  const lookup = (scope: Scope, id: string): SymbolInfo | undefined =>
    scope.symbols.get(id) ??
    (scope.parent ? lookup(scope.parent, id) : undefined);
  const freshScope = (parent?: Scope): Scope => ({
    symbols: new Map(),
    names: new Set(),
    parent,
  });
  const declare = (
    block: CBlock,
    scope: Scope,
    type: string,
    valid = true
  ): SymbolInfo => {
    let name = nameOf(block);
    if (scope.names.has(name)) {
      error(block, `같은 범위에 “${name}” 변수가 이미 선언되어 있습니다.`);
      name += `_bc_${block.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 8) || "duplicate"}`;
    }
    const symbol = {
      id: block.id,
      name,
      type,
      valid: valid && isValidIdentifier(field(block, "NAME")),
    };
    scope.names.add(name);
    scope.symbols.set(block.id, symbol);
    return symbol;
  };
  const resolve = (
    block: CBlock,
    scope: Scope,
    key = "REF"
  ): SymbolInfo | undefined => {
    const id = field(block, key);
    const source = inventory.get(id);
    if (!source || source.disabled) {
      error(
        block,
        id
          ? "참조한 선언 블록이 삭제되었거나 비활성화되었습니다."
          : "참조할 변수를 선택하세요."
      );
      return;
    }
    if (!["c_declare", "c_pointer"].includes(source.type)) {
      error(block, "참조 대상은 변수 또는 포인터 선언 블록이어야 합니다.");
      return;
    }
    const symbol = lookup(scope, id);
    if (!symbol)
      error(
        block,
        "참조 대상이 현재 범위 밖에 있거나 아직 선언되지 않았습니다."
      );
    return symbol;
  };
  const compatible = (block: CBlock, expected: string, actual: string) => {
    if (expected === actual) return true;
    if (numeric(expected) && numeric(actual)) {
      if (
        (actual === "float" && expected !== "float") ||
        (expected === "char" && actual !== "char")
      )
        error(
          block,
          `${actual} 값을 ${expected}에 넣으면 값이 손실될 수 있습니다.`,
          "warning"
        );
      return true;
    }
    error(block, `자료형이 호환되지 않습니다: ${actual} → ${expected}`);
    return false;
  };
  const functionBlocks = roots.filter(
    block => block.type === "c_function" && !block.disabled
  );
  const functionMap = new Map<
    string,
    { block: CBlock; name: string; type: CType }
  >();
  for (const block of functionBlocks) {
    const name = nameOf(block);
    if (functionMap.has(field(block, "NAME")))
      error(block, `함수 “${name}”가 중복 선언되었습니다.`);
    else
      functionMap.set(field(block, "NAME"), {
        block,
        name,
        type: typeOf(block, true),
      });
  }
  const call = (block: CBlock): Expression => {
    const name = field(block, "NAME", "greet");
    const fn = functionMap.get(name);
    if (!fn) {
      error(block, `함수 “${name}”의 선언을 찾을 수 없습니다.`);
      return { code: "0", type: "int" };
    }
    return { code: `${fn.name}()`, type: fn.type };
  };
  const expression = (
    block: CBlock | null,
    scope: Scope,
    fallback = "0"
  ): Expression => {
    if (!block || block.disabled) return { code: fallback, type: "int" };
    processed.add(block.id);
    switch (block.type) {
      case "c_number": {
        const value = field(block, "VALUE", "0");
        if (
          !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ||
          !Number.isFinite(Number(value))
        ) {
          error(block, "유효한 숫자를 입력하세요.");
          return { code: "0", type: "int" };
        }
        const normalized = /^[+-]?\d+$/.test(value)
          ? String(Number(value))
          : value;
        return {
          code: normalized,
          type: /[.eE]/.test(value) ? "float" : "int",
        };
      }
      case "c_string":
        return {
          code: `"${escapeCString(field(block, "TEXT"))}"`,
          type: "char*",
        };
      case "c_read": {
        const symbol = resolve(block, scope);
        return symbol
          ? { code: symbol.name, type: symbol.type }
          : { code: "0", type: "int" };
      }
      case "c_address": {
        const symbol = resolve(block, scope);
        return symbol
          ? { code: `&${symbol.name}`, type: `${symbol.type}*` }
          : { code: "(void *)0", type: "void*" };
      }
      case "c_deref": {
        const symbol = resolve(block, scope);
        if (symbol && !symbol.type.endsWith("*"))
          error(block, "역참조 대상은 포인터여야 합니다.");
        if (symbol && symbol.type.endsWith("*") && symbol.valid)
          return { code: `*${symbol.name}`, type: symbol.type.slice(0, -1) };
        if (symbol && !symbol.valid)
          error(block, "연결이 올바르지 않은 포인터는 역참조할 수 없습니다.");
        return { code: "0", type: "int" };
      }
      case "c_arithmetic":
      case "c_compare": {
        const left = expression(child(block, "A"), scope);
        const right = expression(child(block, "B"), scope);
        const op = field(block, "OP", block.type === "c_compare" ? "==" : "+");
        const allowed =
          block.type === "c_compare"
            ? ["==", "!=", "<", "<=", ">", ">="]
            : ["+", "-", "*", "/", "%"];
        if (!allowed.includes(op)) {
          error(block, "지원하지 않는 연산자입니다.");
          return { code: "0", type: "int" };
        }
        if (!numeric(left.type) || !numeric(right.type))
          error(block, "이 연산에는 숫자 자료형이 필요합니다.");
        if (op === "%" && (left.type === "float" || right.type === "float"))
          error(block, "나머지 연산은 정수에만 사용할 수 있습니다.");
        if (["/", "%"].includes(op) && /^[-+]?0(?:\.0*)?$/.test(right.code))
          error(block, "0으로 나눌 수 없습니다.");
        return {
          code: `(${left.code} ${op} ${right.code})`,
          type:
            block.type === "c_compare"
              ? "int"
              : left.type === "float" || right.type === "float"
                ? "float"
                : "int",
        };
      }
      case "c_call_value": {
        const value = call(block);
        if (value.type === "void") {
          error(block, "void 함수는 값으로 사용할 수 없습니다.");
          return { code: "0", type: "int" };
        }
        return value;
      }
      default:
        error(block, `지원하지 않는 표현식 블록: ${block.type}`);
        return { code: "0", type: "int" };
    }
  };
  let loopCounter = 0;
  const psp = (block: CBlock): boolean => {
    if (!isPspEnabled(enabled)) {
      error(block, "PSPDEV 확장을 먼저 활성화하세요.");
      return false;
    }
    if (target !== "psp") {
      error(block, "PSPDEV 블록은 PSP 대상에서만 사용할 수 있습니다.");
      return false;
    }
    headers.add("pspkernel.h");
    headers.add("pspdebug.h");
    return true;
  };
  const statements = (
    start: CBlock | null | undefined,
    scope: Scope,
    level: number,
    returnType: CType
  ): string[] => {
    const lines: string[] = [];
    const seen = new Set<string>();
    for (let block = start; block; block = block.next) {
      if (seen.has(block.id)) {
        error(block, "블록 연결에 순환이 있습니다.");
        break;
      }
      seen.add(block.id);
      if (block.disabled) continue;
      processed.add(block.id);
      const line = (text: string) => lines.push(indent(level) + text);
      const value = (input = "VALUE", fallback = "0") =>
        expression(child(block!, input), scope, fallback);
      switch (block.type) {
        case "c_declare": {
          const type = typeOf(block);
          const initial = value();
          compatible(block, type, initial.type);
          const symbol = declare(block, scope, type);
          line(`${type} ${symbol.name} = ${initial.code};`);
          break;
        }
        case "c_pointer": {
          const type = typeOf(block);
          const sourceId = field(block, "SOURCE");
          const sourceBlock = inventory.get(sourceId);
          const source = resolve(block, scope, "SOURCE");
          let valid =
            !!source &&
            sourceBlock?.type === "c_declare" &&
            source.type === type &&
            source.valid;
          if (sourceBlock && sourceBlock.type !== "c_declare")
            error(block, "포인터 연결 대상은 일반 변수 선언이어야 합니다.");
          if (source && source.type !== type)
            error(
              block,
              `포인터 자료형 ${type}*와 원본 자료형 ${source.type}이 일치하지 않습니다.`
            );
          const symbol = declare(block, scope, `${type}*`, valid);
          valid = valid && symbol.valid;
          connectors.set(block.id, {
            pointerId: block.id,
            sourceId,
            pointerName: field(block, "NAME", "ptr"),
            sourceName: sourceBlock
              ? field(sourceBlock, "NAME")
              : sourceId
                ? "(삭제된 변수)"
                : "",
            type: `${type}*`,
            valid,
          });
          line(
            `${type} *${symbol.name} = ${valid && source ? `&${source.name}` : `(${type} *)0`};`
          );
          break;
        }
        case "c_assign": {
          const symbol = resolve(block, scope);
          let destination = symbol?.name ?? "";
          let type = symbol?.type ?? "int";
          if (field(block, "MODE") === "DEREF") {
            if (!symbol?.type.endsWith("*") || !symbol.valid) {
              error(
                block,
                "올바르게 연결된 포인터만 역참조하여 대입할 수 있습니다."
              );
              destination = "";
            } else {
              destination = `*${symbol.name}`;
              type = symbol.type.slice(0, -1);
            }
          }
          const initial = value();
          if (destination && compatible(block, type, initial.type))
            line(`${destination} = ${initial.code};`);
          else line("/* 잘못된 대입 */");
          break;
        }
        case "c_print_text":
          headers.add("stdio.h");
          line(
            `printf("%s\\n", "${escapeCString(field(block, "TEXT", "Hello, BlockC!"))}");`
          );
          break;
        case "c_print_value": {
          headers.add("stdio.h");
          const initial = value();
          const format =
            initial.type === "float"
              ? "%g"
              : initial.type === "char"
                ? "%c"
                : initial.type === "char*" &&
                    child(block, "VALUE")?.type === "c_string"
                  ? "%s"
                  : initial.type.endsWith("*")
                    ? "%p"
                    : "%d";
          line(
            `printf("${format}\\n", ${format === "%p" ? `(void *)(${initial.code})` : initial.code});`
          );
          break;
        }
        case "c_if": {
          const test = value("CONDITION");
          line(`if (${test.code}) {`);
          lines.push(
            ...statements(
              child(block, "BODY"),
              freshScope(scope),
              level + 1,
              returnType
            )
          );
          if (child(block, "ELSE")) {
            line("} else {");
            lines.push(
              ...statements(
                child(block, "ELSE"),
                freshScope(scope),
                level + 1,
                returnType
              )
            );
          }
          line("}");
          break;
        }
        case "c_while": {
          const test = value("CONDITION");
          line(`while (${test.code}) {`);
          lines.push(
            ...statements(
              child(block, "BODY"),
              freshScope(scope),
              level + 1,
              returnType
            )
          );
          line("}");
          break;
        }
        case "c_repeat": {
          const times = value("TIMES", "10");
          if (!numeric(times.type))
            error(block, "반복 횟수는 숫자여야 합니다.");
          const index = `_bc_i_${loopCounter++}`;
          const limit = `${index}_limit`;
          line(
            `for (int ${index} = 0, ${limit} = (int)(${times.code}); ${index} < ${limit}; ++${index}) {`
          );
          lines.push(
            ...statements(
              child(block, "BODY"),
              freshScope(scope),
              level + 1,
              returnType
            )
          );
          line("}");
          break;
        }
        case "c_return": {
          if (returnType === "void") {
            if (child(block, "VALUE"))
              error(block, "void 함수는 반환값을 가질 수 없습니다.");
            line("return;");
          } else {
            const initial = value();
            compatible(block, returnType, initial.type);
            line(`return ${initial.code};`);
          }
          if (block.next && !block.next.disabled)
            error(
              block.next,
              "return 뒤의 코드는 실행되지 않습니다.",
              "warning"
            );
          break;
        }
        case "c_call": {
          const result = call(block);
          line(
            result.code === "0" ? "/* 선언되지 않은 함수 */" : `${result.code};`
          );
          break;
        }
        case "c_psp_init":
          if (psp(block)) line("pspDebugScreenInit();");
          break;
        case "c_psp_print":
          if (psp(block))
            line(
              `pspDebugScreenPrintf("%s\\n", "${escapeCString(field(block, "TEXT", "Hello, PSP!"))}");`
            );
          break;
        case "c_psp_wait": {
          if (psp(block)) {
            const duration = value("SECONDS", "1");
            if (!numeric(duration.type))
              error(block, "대기 시간은 숫자여야 합니다.");
            line(
              `sceKernelDelayThread((unsigned int)((${duration.code}) * 1000000));`
            );
          }
          break;
        }
        case "c_psp_exit":
          if (psp(block)) line("sceKernelExitGame();");
          break;
        default:
          error(block, `지원하지 않는 명령 블록: ${block.type}`);
          line(`/* 지원하지 않는 블록 */`);
      }
    }
    return lines;
  };
  for (const block of roots) {
    if (block.disabled || block.type !== "c_include") continue;
    processed.add(block.id);
    const header = field(block, "HEADER", "stdio.h");
    const extension = extensionForHeader(header);
    if (!extension) error(block, `지원하지 않는 헤더: ${header}`);
    else if (extension.kind === "sdk") {
      if (psp(block)) headers.add(header);
    } else headers.add(header);
  }
  const functions: string[] = [];
  for (const { block, name, type } of functionMap.values()) {
    processed.add(block.id);
    const body = child(block, "BODY") ?? block.next;
    const lines = statements(body, freshScope(), 1, type);
    let tail = body;
    const tailSeen = new Set<string>();
    while (tail?.next && !tailSeen.has(tail.id)) {
      tailSeen.add(tail.id);
      tail = tail.next;
    }
    if (type !== "void" && (!tail || tail.type !== "c_return"))
      lines.push(`    return ${type === "char" ? "'\\0'" : "0"};`);
    functions.push(`${type} ${name}(void) {\n${lines.join("\n")}\n}`);
  }
  const mains = roots.filter(
    block => block.type === "c_main" && !block.disabled
  );
  if (mains.length > 1)
    mains
      .slice(1)
      .forEach(block => error(block, "main 함수는 하나만 사용할 수 있습니다."));
  const main = mains[0];
  let mainLines: string[] = [];
  if (main) {
    processed.add(main.id);
    const body = child(main, "BODY") ?? main.next;
    mainLines = statements(body, freshScope(), 1, "int");
    let tail = body;
    const seen = new Set<string>();
    while (tail?.next && !seen.has(tail.id)) {
      seen.add(tail.id);
      tail = tail.next;
    }
    if (!tail || tail.type !== "c_return" || tail.disabled)
      mainLines.push("    return 0;");
  } else {
    diagnostics.push({
      severity: "warning",
      message: "main 블록을 추가하면 프로그램이 시작됩니다.",
    });
    mainLines = ["    return 0;"];
  }
  for (const block of inventory.values()) {
    if (block.disabled) continue;
    if (block.type === "c_pointer" && !connectors.has(block.id)) {
      const sourceId = field(block, "SOURCE");
      connectors.set(block.id, {
        pointerId: block.id,
        sourceId,
        pointerName: field(block, "NAME"),
        sourceName: sourceId
          ? field(
              inventory.get(sourceId) ?? { id: "", type: "" },
              "NAME",
              "(삭제된 변수)"
            )
          : "",
        type: `${typeOf(block)}*`,
        valid: false,
      });
      error(block, "포인터 선언을 실행 가능한 함수 본문에 연결하세요.");
    }
  }
  roots
    .filter(
      block =>
        !block.disabled &&
        !["c_main", "c_function", "c_include"].includes(block.type)
    )
    .forEach(block =>
      error(block, "이 블록은 함수 본문에 연결되어 있지 않습니다.", "warning")
    );
  const variables = [...inventory.values()]
    .filter(
      block =>
        !block.disabled && ["c_declare", "c_pointer"].includes(block.type)
    )
    .map(block => ({
      id: block.id,
      name: field(block, "NAME"),
      type: `${typeOf(block)}${block.type === "c_pointer" ? "*" : ""}`,
    }));
  const prelude = [...headers].sort().map(header => `#include <${header}>`);
  if (headers.has("pspkernel.h"))
    prelude.push(
      "",
      'PSP_MODULE_INFO("BlockC", 0, 1, 0);',
      "PSP_MAIN_THREAD_ATTR(THREAD_ATTR_USER | THREAD_ATTR_VFPU);"
    );
  const prototypes = [...functionMap.values()].map(
    fn => `${fn.type} ${fn.name}(void);`
  );
  const code =
    [
      prelude.join("\n"),
      prototypes.join("\n"),
      ...functions,
      `int main(void) {\n${mainLines.join("\n")}\n}`,
    ]
      .filter(Boolean)
      .join("\n\n") + "\n";
  return {
    code,
    blockCount: inventory.size,
    diagnostics,
    connectors: [...connectors.values()],
    variables,
  };
}

/** Structural adapter accepts both Scratch's real workspace and a headless Blockly Workspace. */
export interface ReadableBlock {
  id: string;
  type: string;
  inputList: {
    name: string;
    fieldRow: { name?: string; getValue(): unknown }[];
    connection: { targetBlock(): ReadableBlock | null } | null;
  }[];
  getNextBlock(): ReadableBlock | null;
  isEnabled(): boolean;
}
export interface ReadableWorkspace {
  getTopBlocks(ordered: boolean): ReadableBlock[];
}
export function workspaceToRecords(workspace: ReadableWorkspace): CBlock[] {
  const seen = new Map<string, CBlock>();
  const convert = (block: ReadableBlock | null): CBlock | null => {
    if (!block) return null;
    if (seen.has(block.id)) return seen.get(block.id)!;
    const result: CBlock = {
      id: block.id,
      type: block.type,
      fields: {},
      inputs: {},
      disabled: !block.isEnabled(),
    };
    seen.set(block.id, result);
    for (const input of block.inputList) {
      for (const item of input.fieldRow)
        if (item.name)
          result.fields![item.name] = String(item.getValue() ?? "");
      if (input.connection)
        result.inputs![input.name] = convert(input.connection.targetBlock());
    }
    result.next = convert(block.getNextBlock());
    return result;
  };
  return workspace.getTopBlocks(true).map(block => convert(block)!);
}
export function generateWorkspaceC(
  workspace: ReadableWorkspace,
  options: GeneratorOptions = {}
): CGenerationResult {
  return generateC(workspaceToRecords(workspace), options);
}
export const generateCode = generateWorkspaceC;
