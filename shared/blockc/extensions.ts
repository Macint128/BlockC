import type { Target } from "./types";

export interface BlockCExtension {
  id: string;
  name: string;
  description: string;
  kind: "include" | "sdk";
  category: string;
  headers: readonly string[];
  targets: readonly Target[];
  color: string;
  icon: string;
}
export const EXTENSIONS: readonly BlockCExtension[] = [
  {
    id: "stdio",
    name: "표준 입출력",
    description: "printf · scanf 등 표준 입출력 함수",
    kind: "include",
    category: "입출력",
    headers: ["stdio.h"],
    targets: ["linux", "psp"],
    color: "#a855f7",
    icon: "terminal",
  },
  {
    id: "stdlib",
    name: "표준 라이브러리",
    description: "메모리, 변환, 난수 등 표준 C 함수",
    kind: "include",
    category: "함수",
    headers: ["stdlib.h"],
    targets: ["linux", "psp"],
    color: "#6366f1",
    icon: "boxes",
  },
  {
    id: "math",
    name: "수학",
    description: "수학 함수 헤더 · 링크 시 -lm 필요",
    kind: "include",
    category: "연산",
    headers: ["math.h"],
    targets: ["linux", "psp"],
    color: "#22c55e",
    icon: "sigma",
  },
  {
    id: "string",
    name: "문자열",
    description: "문자열 처리 함수 헤더",
    kind: "include",
    category: "연산",
    headers: ["string.h"],
    targets: ["linux", "psp"],
    color: "#14b8a6",
    icon: "text",
  },
  {
    id: "pspdev",
    name: "PSPDEV",
    description: "PSP 디버그 화면과 커널 제어 · PSP SDK 필요",
    kind: "sdk",
    category: "PSPDEV",
    headers: ["pspkernel.h", "pspdebug.h"],
    targets: ["psp"],
    color: "#ef4770",
    icon: "gamepad",
  },
];
export const EXTENSION_CATALOG = EXTENSIONS;
export const extensions = EXTENSIONS;
export const EXTENSIONS_BY_ID = Object.fromEntries(
  EXTENSIONS.map(extension => [extension.id, extension])
) as Record<string, BlockCExtension>;
export function isPspEnabled(ids: readonly string[] = []): boolean {
  return ids.some(id => ["pspdev", "psp", "PSPDEV"].includes(id));
}
export function extensionForHeader(
  header: string
): BlockCExtension | undefined {
  return EXTENSIONS.find(extension => extension.headers.includes(header));
}
