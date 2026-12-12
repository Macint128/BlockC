import { createRequire } from "node:module";
import { afterAll, describe, expect, it, vi } from "vitest";
import Blockly from "blockly/core";
import * as Scratch from "scratch-blocks";
import { POINTER_EXAMPLE_XML } from "../../../shared/blockc/examples";
import { generateWorkspaceC } from "../../../shared/blockc/generator";
import { refreshReferences, registerBlockC } from "./blocks";
const require = createRequire(import.meta.url);
const { JSDOM } = createRequire(require.resolve("blockly"))("jsdom");
const { window } = new JSDOM("<!doctype html><html><body></body></html>");
vi.stubGlobal("document", window.document);
afterAll(() => {
  vi.unstubAllGlobals();
  window.close();
});
Scratch.utils.xml.injectDependencies({
  document: window.document,
  DOMParser: window.DOMParser,
  XMLSerializer: window.XMLSerializer,
});
describe("scratch-blocks installed exports", () => {
  it("registers blocks in Scratch's own bundled Blockly registry", () => {
    expect(Scratch.Blocks).not.toBe(Blockly.Blocks);
    registerBlockC(Scratch);
    const ws = new Scratch.Workspace();
    try {
      Scratch.Xml.domToWorkspace(
        Scratch.utils.xml.textToDom(POINTER_EXAMPLE_XML),
        ws
      );
      const result = generateWorkspaceC(ws);
      expect(result.diagnostics).toEqual([]);
      expect(result.connectors[0].valid).toBe(true);
      ws.getBlockById("count")!.setFieldValue("renamed", "NAME");
      refreshReferences(ws);
      expect(generateWorkspaceC(ws).code).toContain("&renamed");
      expect(
        ws.getBlockById("count-pointer")!.getField("SOURCE")!.getText()
      ).toBe("renamed");
    } finally {
      ws.dispose();
    }
  });
  it("uses the real Scratch classic renderer and Korean locale", () => {
    const renderer = Scratch.blockRendering.init(
      "scratch_classic",
      Scratch.Themes.Classic
    );
    expect(renderer.getClassName()).toBe("scratch-renderer");
    expect(Scratch.ScratchBlocksTheme.CLASSIC).toBe("classic");
    expect(Scratch.ScratchMsgs.locales.ko).toBeDefined();
    renderer.dispose();
  });
});
