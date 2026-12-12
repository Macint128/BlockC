import { afterEach, describe, expect, it } from "vitest";
import Blockly from "blockly/core";
import { generateWorkspaceC } from "../../../shared/blockc/generator";
import {
  POINTER_EXAMPLE_XML,
  PSP_EXAMPLE_XML,
} from "../../../shared/blockc/examples";
import { createToolbox, refreshReferences, registerBlockC } from "./blocks";
registerBlockC(Blockly);
const workspaces: Blockly.Workspace[] = [];
const load = (xml = POINTER_EXAMPLE_XML) => {
  const workspace = new Blockly.Workspace();
  workspaces.push(workspace);
  Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml), workspace);
  refreshReferences(workspace);
  return workspace;
};
afterEach(() => workspaces.splice(0).forEach(workspace => workspace.dispose()));
describe("real Blockly workspace integration", () => {
  it("loads real connected blocks and generates the default example", () => {
    const ws = load();
    expect(ws.getBlockById("main")?.getInputTargetBlock("BODY")?.id).toBe(
      "count"
    );
    expect(ws.getBlockById("count")?.getNextBlock()?.id).toBe("count-pointer");
    expect(generateWorkspaceC(ws).diagnostics).toEqual([]);
    expect(generateWorkspaceC(ws).code).toContain(
      'printf("%d\\n", *countPtr);'
    );
  });
  it("round-trips XML with stable source IDs and renamed labels", () => {
    const ws = load();
    ws.getBlockById("count")!.setFieldValue("renamed", "NAME");
    refreshReferences(ws);
    expect(ws.getBlockById("count-pointer")!.getFieldValue("SOURCE")).toBe(
      "count"
    );
    expect(
      ws.getBlockById("count-pointer")!.getField("SOURCE")!.getText()
    ).toBe("renamed");
    const xml = Blockly.Xml.domToText(Blockly.Xml.workspaceToDom(ws));
    const restored = load(xml);
    expect(generateWorkspaceC(restored).connectors[0]).toMatchObject({
      sourceId: "count",
      sourceName: "renamed",
      valid: true,
    });
  });
  it("retains a deleted reference ID rather than silently switching variables", () => {
    const ws = load();
    ws.getBlockById("count")!.dispose(true);
    refreshReferences(ws);
    expect(ws.getBlockById("count-pointer")!.getFieldValue("SOURCE")).toBe(
      "count"
    );
    const generated = generateWorkspaceC(ws);
    expect(generated.connectors[0].valid).toBe(false);
    expect(generated.diagnostics.some(d => d.message.includes("삭제"))).toBe(
      true
    );
    const restored = load(
      Blockly.Xml.domToText(Blockly.Xml.workspaceToDom(ws))
    );
    expect(
      restored.getBlockById("count-pointer")!.getFieldValue("SOURCE")
    ).toBe("count");
  });
  it("flags statement reordering in a real workspace", () => {
    const ws = load();
    const main = ws.getBlockById("main")!,
      source = ws.getBlockById("count")!,
      pointer = ws.getBlockById("count-pointer")!,
      print = ws.getBlockById("print")!;
    pointer.previousConnection!.disconnect();
    source.previousConnection!.disconnect();
    pointer.nextConnection!.disconnect();
    main.getInput("BODY")!.connection!.connect(pointer.previousConnection!);
    pointer.nextConnection!.connect(source.previousConnection!);
    source.nextConnection!.connect(print.previousConnection!);
    expect(generateWorkspaceC(ws).connectors[0].valid).toBe(false);
  });
  it("flags source moving into a branch scope", () => {
    const ws = load();
    const source = ws.getBlockById("count")!,
      pointer = ws.getBlockById("count-pointer")!,
      main = ws.getBlockById("main")!;
    pointer.previousConnection!.disconnect();
    source.previousConnection!.disconnect();
    const branch = ws.newBlock("c_if");
    branch.getInput("BODY")!.connection!.connect(source.previousConnection!);
    main.getInput("BODY")!.connection!.connect(branch.previousConnection!);
    branch.nextConnection!.connect(pointer.previousConnection!);
    expect(generateWorkspaceC(ws).connectors[0].valid).toBe(false);
  });
  it("loads PSP example and gates its SDK functions", () => {
    const ws = load(PSP_EXAMPLE_XML);
    const result = generateWorkspaceC(ws, {
      target: "psp",
      enabledExtensions: ["pspdev"],
    });
    expect(result.diagnostics).toEqual([]);
    expect(result.code).toContain("sceKernelDelayThread");
    expect(result.code).toContain("sceKernelExitGame");
  });
  it("uses Korean toolbox categories and conditional PSPDEV", () => {
    const names = (enabled: string[]) =>
      createToolbox(enabled).contents.map(category =>
        "name" in category ? category.name : ""
      );
    expect(names([])).toEqual([
      "변수",
      "포인터",
      "제어",
      "연산",
      "함수",
      "입출력",
    ]);
    expect(names(["pspdev"])).toContain("PSPDEV");
  });
});
