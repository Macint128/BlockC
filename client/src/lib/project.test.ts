import { afterEach, describe, expect, it, vi } from "vitest";
import { loadStoredProject, parseProject, readSetting } from "./project";
const file = {
  format: "blockc",
  version: 1,
  name: "C 프로젝트",
  target: "linux",
  extensions: ["stdio", "pspdev"],
  xml: "<xml></xml>",
};
afterEach(() => vi.unstubAllGlobals());
describe("BlockC project files", () => {
  it("preserves the workspace, target and extensions in a round trip", () => {
    expect(parseProject(JSON.stringify(file))).toEqual(file);
  });
  it("rejects unsupported versions, invalid target and non-string extension values", () => {
    for (const change of [
      { version: 2 },
      { target: "shell" },
      { extensions: [null] },
      { xml: null },
    ])
      expect(() =>
        parseProject(JSON.stringify({ ...file, ...change }))
      ).toThrow();
  });
  it("rejects malformed JSON and null rather than crashing with a TypeError", () => {
    expect(() => parseProject("{")).toThrow("JSON");
    expect(() => parseProject("null")).toThrow("BlockC");
  });
  it("deduplicates extensions and bounds the display name", () => {
    const p = parseProject(
      JSON.stringify({
        ...file,
        name: "x".repeat(90),
        extensions: ["stdio", "stdio"],
      })
    );
    expect(p.extensions).toEqual(["stdio"]);
    expect(p.name).toHaveLength(80);
  });
  it("rejects oversized source files", () => {
    expect(() =>
      parseProject(JSON.stringify({ ...file, xml: "x".repeat(2_000_000) }))
    ).toThrow("2MB");
  });
  it("handles denied localStorage and invalid stored files without blocking startup", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
    });
    expect(readSetting("key", "fallback")).toBe("fallback");
    expect(loadStoredProject()).toBeNull();
    vi.stubGlobal("localStorage", { getItem: () => "{" });
    expect(loadStoredProject()).toBeNull();
  });
});
