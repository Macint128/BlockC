import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import * as Scratch from "scratch-blocks";
import * as Korean from "blockly/msg/ko";
import { generateWorkspaceC } from "../../../shared/blockc/generator";
import { getExampleXml } from "../../../shared/blockc/examples";
import type {
  PointerConnector,
  Target,
  WorkspaceHandle,
  WorkspaceSnapshot,
} from "../../../shared/blockc/types";
import { createToolbox, refreshReferences, registerBlockC } from "./blocks";
import "./workspace.css";

export type {
  WorkspaceHandle,
  WorkspaceSnapshot,
} from "../../../shared/blockc/types";
export interface ScratchWorkspaceProps {
  onChange(snapshot: WorkspaceSnapshot): void;
  enabledExtensions: string[];
  target: Target;
  initialXml?: string;
}
interface ConnectorPath extends PointerConnector {
  path: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

function makeTheme() {
  return Scratch.Theme.defineTheme("blockc-dark", {
    name: "blockc-dark",
    base: Scratch.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: "#171a22",
      toolboxBackgroundColour: "#1c202b",
      toolboxForegroundColour: "#ffffff",
      flyoutBackgroundColour: "#202530",
      flyoutForegroundColour: "#ffffff",
      flyoutOpacity: 1,
      scrollbarColour: "#454c61",
      scrollbarOpacity: 0.65,
      insertionMarkerColour: "#ffffff",
      insertionMarkerOpacity: 0.35,
      selectedGlowColour: "#67e8f9",
      selectedGlowOpacity: 0.85,
      replacementGlowColour: "#ffffff",
      replacementGlowOpacity: 0.5,
    },
    fontStyle: {
      family: '"Pretendard", "Noto Sans KR", Arial, sans-serif',
      weight: "600",
      size: 11,
    },
  });
}

/** Actual scratch-blocks 2.2 workspace, not a visual imitation. */
export const ScratchWorkspace = forwardRef<
  WorkspaceHandle,
  ScratchWorkspaceProps
>(function ScratchWorkspace(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const workspace = useRef<Scratch.WorkspaceSvg | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const frame = useRef<number | null>(null);
  const disposed = useRef(false);
  const [paths, setPaths] = useState<ConnectorPath[]>([]);
  const [initialError, setInitialError] = useState("");

  const save = useCallback(() => {
    const ws = workspace.current;
    return ws
      ? Scratch.Xml.domToText(Scratch.Xml.workspaceToDom(ws))
      : '<xml xmlns="https://developers.google.com/blockly/xml"></xml>';
  }, []);

  const publish = useCallback(() => {
    const ws = workspace.current;
    if (!ws || disposed.current) return;
    if (!ws.isDragging()) refreshReferences(ws);
    const result = generateWorkspaceC(ws, {
      target: latest.current.target,
      enabledExtensions: latest.current.enabledExtensions,
    });
    latest.current.onChange({ ...result, xml: save() });
    const bounds = host.current?.getBoundingClientRect();
    if (!bounds) return;
    const drawn: ConnectorPath[] = [];
    for (const connector of result.connectors) {
      if (!connector.sourceId) continue;
      const source = ws.getBlockById(connector.sourceId);
      const pointer = ws.getBlockById(connector.pointerId);
      if (!source || !pointer || !source.rendered || !pointer.rendered)
        continue;
      const sourcePath = source.getSvgRoot().querySelector(".blocklyPath");
      const pointerPath = pointer.getSvgRoot().querySelector(".blocklyPath");
      const a = (sourcePath ?? source.getSvgRoot()).getBoundingClientRect();
      const b = (pointerPath ?? pointer.getSvgRoot()).getBoundingClientRect();
      const startX = a.right - bounds.left + 4,
        startY = a.top - bounds.top + Math.min(a.height, 36 * ws.scale) / 2;
      const endX = b.right - bounds.left + 4,
        endY = b.top - bounds.top + Math.min(b.height, 36 * ws.scale) / 2;
      const curve = Math.max(startX, endX) + 44 * ws.scale;
      drawn.push({
        ...connector,
        startX,
        startY,
        endX,
        endY,
        path: `M ${startX} ${startY} C ${curve} ${startY}, ${curve} ${endY}, ${endX} ${endY}`,
      });
    }
    setPaths(drawn);
  }, [save]);
  const schedule = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      publish();
    });
  }, [publish]);

  const load = useCallback(
    (xml: string) => {
      const ws = workspace.current;
      if (!ws) return;
      let dom: Element;
      try {
        dom = Scratch.utils.xml.textToDom(xml);
      } catch {
        throw new Error("올바른 Blockly XML 파일이 아닙니다.");
      }
      if (dom.localName !== "xml")
        throw new Error("워크스페이스 XML의 루트는 xml이어야 합니다.");
      const blocks = Array.from(dom.querySelectorAll("block, shadow"));
      if (blocks.length > 5000)
        throw new Error("한 번에 5,000개 이하의 블록을 불러올 수 있습니다.");
      for (const block of blocks) {
        const type = block.getAttribute("type") ?? "";
        if (!type.startsWith("c_") || !Scratch.Blocks[type])
          throw new Error(`지원하지 않는 블록: ${type}`);
      }
      const previous = save();
      Scratch.Events.setGroup(true);
      try {
        ws.clear();
        Scratch.Xml.domToWorkspace(dom, ws);
        refreshReferences(ws);
        setInitialError("");
      } catch (cause) {
        ws.clear();
        Scratch.Xml.domToWorkspace(Scratch.utils.xml.textToDom(previous), ws);
        throw new Error(
          "워크스페이스를 불러오지 못했습니다. 이전 작업은 복원되었습니다.",
          { cause }
        );
      } finally {
        Scratch.Events.setGroup(false);
      }
      schedule();
    },
    [save, schedule]
  );

  useImperativeHandle(
    ref,
    () => ({
      save,
      load,
      reset(example = "pointer") {
        load(getExampleXml(example));
        workspace.current?.clearUndo();
        workspace.current?.setScale(0.85);
        workspace.current?.scroll(0, 0);
        schedule();
      },
      undo() {
        workspace.current?.undo(false);
        schedule();
      },
      redo() {
        workspace.current?.undo(true);
        schedule();
      },
      zoom(amount) {
        if (Number.isFinite(amount)) workspace.current?.zoomCenter(amount);
        schedule();
      },
      center() {
        workspace.current?.scrollCenter();
        schedule();
      },
      selectCategory(name) {
        const toolbox = workspace.current?.getToolbox() as
          | Scratch.Toolbox
          | null
          | undefined;
        const category = toolbox
          ?.getToolboxItems()
          .find(
            item =>
              "getName" in item &&
              (item as Scratch.ToolboxCategory).getName() === name
          );
        if (category) toolbox?.setSelectedItem(category);
        schedule();
      },
      highlight(id) {
        const ws = workspace.current;
        ws?.highlightBlock(id);
        if (ws?.getBlockById(id)) ws.centerOnBlock(id, true);
        schedule();
      },
      connect(pointerId, sourceId) {
        const ws = workspace.current;
        const pointer = ws?.getBlockById(pointerId),
          source = ws?.getBlockById(sourceId);
        if (!pointer || pointer.type !== "c_pointer")
          throw new Error("포인터 선언 블록을 선택하세요.");
        if (!source || source.type !== "c_declare")
          throw new Error("연결할 변수 선언 블록을 선택하세요.");
        Scratch.Events.setGroup(true);
        try {
          pointer.setFieldValue(sourceId, "SOURCE");
          refreshReferences(ws!);
        } finally {
          Scratch.Events.setGroup(false);
        }
        schedule();
      },
      disconnect(pointerId) {
        const pointer = workspace.current?.getBlockById(pointerId);
        if (!pointer || pointer.type !== "c_pointer") return;
        pointer.setFieldValue("", "SOURCE");
        schedule();
      },
    }),
    [load, save, schedule]
  );

  useEffect(() => {
    if (!canvas.current) return;
    disposed.current = false;
    // Scratch bundles its own Blockly registry: all UI blocks must register there.
    const locale: Record<string, string> = {};
    for (const [key, value] of Object.entries(Korean))
      if (typeof value === "string") locale[key] = value;
    Scratch.setLocale(locale);
    Scratch.ScratchMsgs.setLocale("ko");
    Object.assign(Scratch.Msg, {
      UNDO: "실행 취소",
      REDO: "다시 실행",
      CLEAN_UP: "블록 정리",
      DELETE_BLOCK: "블록 삭제",
      DELETE_ALL_BLOCKS: "모든 블록을 삭제할까요?",
      DUPLICATE_BLOCK: "복제",
      ADD_COMMENT: "주석 추가",
      REMOVE_COMMENT: "주석 삭제",
      COLLAPSE_BLOCK: "블록 접기",
      EXPAND_BLOCK: "블록 펼치기",
      HELP: "도움말",
    });
    registerBlockC(Scratch);
    const ws = Scratch.inject(canvas.current, {
      // makeTheme() already inherits Scratch's Classic theme. Passing both
      // scratchTheme and theme makes Scratch Blocks initialize the renderer
      // twice and can leave block styles undefined in production bundles.
      theme: makeTheme(),
      toolbox: createToolbox(latest.current.enabledExtensions),
      grid: { spacing: 24, length: 2, colour: "#303442", snap: false },
      zoom: {
        controls: false,
        wheel: true,
        startScale: 0.85,
        maxScale: 2,
        minScale: 0.35,
        scaleSpeed: 1.15,
      },
      move: { scrollbars: true, drag: true, wheel: true },
      trashcan: false,
      sounds: false,
      comments: false,
      collapse: false,
      rtl: false,
    });
    workspace.current = ws;
    const onEvent = () => schedule();
    ws.addChangeListener(onEvent);
    try {
      load(latest.current.initialXml ?? getExampleXml("pointer"));
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "예제를 불러오지 못했습니다.";
      setInitialError(message);
      load(getExampleXml("pointer"));
      setInitialError(message);
    }
    ws.clearUndo();
    const resize = () => {
      if (!disposed.current) {
        Scratch.svgResize(ws);
        schedule();
      }
    };
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    if (host.current) observer?.observe(host.current);
    window.addEventListener("resize", resize);
    resize();
    return () => {
      disposed.current = true;
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
      ws.removeChangeListener(onEvent);
      ws.dispose();
      workspace.current = null;
    };
  }, [load, schedule]);

  const extensionKey = props.enabledExtensions.join("|");
  useEffect(() => {
    const ws = workspace.current;
    if (!ws) return;
    ws.updateToolbox(createToolbox(latest.current.enabledExtensions));
    schedule();
  }, [extensionKey, props.target, schedule]);

  return (
    <div ref={host} className="blockc-workspace" aria-label="C 블록 작업 공간">
      <div ref={canvas} className="blockc-workspace-canvas" />
      <svg className="blockc-pointer-overlay" aria-hidden="true">
        {paths.map(connector => (
          <g
            key={connector.pointerId}
            className={
              connector.valid
                ? "blockc-connector-valid"
                : "blockc-connector-invalid"
            }
          >
            <path
              d={connector.path}
              fill="none"
              strokeWidth="2"
              strokeDasharray="5 5"
            />
            <circle cx={connector.startX} cy={connector.startY} r="3.5" />
            <circle cx={connector.endX} cy={connector.endY} r="3.5" />
          </g>
        ))}
      </svg>
      {initialError && (
        <div className="blockc-workspace-error" role="alert">
          {initialError}
        </div>
      )}
    </div>
  );
});
ScratchWorkspace.displayName = "ScratchWorkspace";
export default ScratchWorkspace;
