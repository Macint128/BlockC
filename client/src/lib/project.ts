export type BlockCTarget = "linux" | "psp";
export interface ProjectFile {
  format: "blockc";
  version: 1;
  name: string;
  target: BlockCTarget;
  extensions: string[];
  xml: string;
}
/** Structural validation only; the Scratch component validates block XML before replacing a workspace. */
export function parseProject(text: string): ProjectFile {
  if (new TextEncoder().encode(text).length > 2_000_000)
    throw new Error("파일 크기는 2MB 이하여야 합니다.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("올바른 JSON 프로젝트 파일이 아닙니다.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("지원하는 BlockC 프로젝트 파일이 아닙니다.");
  const p = value as Record<string, unknown>;
  if (
    p.format !== "blockc" ||
    p.version !== 1 ||
    typeof p.xml !== "string" ||
    !["linux", "psp"].includes(String(p.target)) ||
    !Array.isArray(p.extensions) ||
    p.extensions.length > 32 ||
    p.extensions.some(
      v => typeof v !== "string" || !/^[a-z][a-z0-9_-]{0,63}$/i.test(v)
    )
  ) {
    throw new Error("지원하는 BlockC 프로젝트 파일이 아닙니다.");
  }
  return {
    format: "blockc",
    version: 1,
    name:
      typeof p.name === "string"
        ? p.name.slice(0, 80) || "가져온 프로젝트"
        : "가져온 프로젝트",
    target: p.target as BlockCTarget,
    extensions: [...new Set(p.extensions as string[])],
    xml: p.xml,
  };
}
/** Third-party iframe/privacy settings can deny storage access; never prevent the editor from loading. */
export function readSetting(key: string, fallback = ""): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
export function loadStoredProject(
  key = "blockc.project.v1"
): ProjectFile | null {
  const value = readSetting(key);
  if (!value) return null;
  try {
    return parseProject(value);
  } catch {
    return null;
  }
}
