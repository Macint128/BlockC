import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Blocks,
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  FolderOpen,
  GitBranch,
  Github,
  Link2,
  Play,
  Plus,
  Puzzle,
  Save,
  Settings2,
  Terminal,
  X,
  Download,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Check,
  CircleHelp,
  Search,
  Cpu,
  Smartphone,
  ExternalLink,
  Copy,
  Unplug,
  Loader2,
  PanelRightClose,
  Upload,
  BookOpen,
} from "lucide-react";
import { toast } from "sonner";
import ScratchWorkspace, {
  type WorkspaceHandle,
  type WorkspaceSnapshot,
} from "@/blockc/ScratchWorkspace";
import { BrowserLinuxBuilder } from "@/build/linux";
import {
  loadStoredProject,
  parseProject,
  readSetting,
  type ProjectFile,
} from "@/lib/project";
import "./blockc.css";

type Target = "linux" | "psp";
const STORAGE = "blockc.project.v1";
const empty: WorkspaceSnapshot = {
  code: "",
  xml: "",
  blockCount: 0,
  diagnostics: [],
  connectors: [],
  variables: [],
};
const restored = loadStoredProject(STORAGE);
function IconButton({
  label,
  children,
  onClick,
  active,
  disabled,
}: {
  label: string;
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      className={`icon-button ${active ? "active" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
function Modal({
  title,
  caption,
  children,
  onClose,
}: {
  title: string;
  caption?: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="modal-scrim" onClick={onClose}>
      <section
        className="bc-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={e => e.stopPropagation()}
      >
        <header>
          <div>
            <h2>{title}</h2>
            {caption && <p>{caption}</p>}
          </div>
          <IconButton label="닫기" onClick={onClose}>
            <X size={20} />
          </IconButton>
        </header>
        {children}
      </section>
    </div>
  );
}
function SourceCode({ code }: { code: string }) {
  return (
    <div className="source-lines">
      {code.split("\n").map((line, i) => (
        <div className="source-line" key={i}>
          <span className="line-number">{i + 1}</span>
          <code>
            {line
              .split(
                /(\/\/.*$|"(?:[^"\\]|\\.)*"|\b(?:int|float|char|void|return|if|else|while|for|const|include|define)\b|\b\d+\b)/g
              )
              .map((part, j) => (
                <span
                  key={j}
                  className={
                    part.startsWith("//")
                      ? "syntax-comment"
                      : part.startsWith('"')
                        ? "syntax-string"
                        : /^(int|float|char|void|return|if|else|while|for|const|include|define)$/.test(
                              part
                            )
                          ? "syntax-keyword"
                          : /^\d+$/.test(part)
                            ? "syntax-number"
                            : ""
                  }
                >
                  {part}
                </span>
              ))}
          </code>
        </div>
      ))}
    </div>
  );
}

export default function Home() {
  const workspace = useRef<WorkspaceHandle>(null);
  const builder = useRef<BrowserLinuxBuilder | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>(empty);
  const [name, setName] = useState(restored?.name || "포인터로 시작하기");
  const [target, setTarget] = useState<Target>(restored?.target || "linux");
  const [extensions, setExtensions] = useState<string[]>(
    restored?.extensions || ["stdio", "pspdev"]
  );
  const [mode, setMode] = useState<"blocks" | "connectors">("blocks");
  const [modal, setModal] = useState<
    "extensions" | "settings" | "help" | "examples" | "github" | null
  >(null);
  const [extFilter, setExtFilter] = useState<"all" | "sdk" | "include">("all");
  const [extSearch, setExtSearch] = useState("");
  const [terminalTab, setTerminalTab] = useState<"output" | "problems">(
    "output"
  );
  const [logs, setLogs] = useState<string[]>([
    "BlockC 작업 공간이 준비되었습니다.",
    "블록을 연결하면 main.c가 실시간으로 생성됩니다.",
  ]);
  const [building, setBuilding] = useState(false);
  const [buildState, setBuildState] = useState("대기 중");
  const [saved, setSaved] = useState(Boolean(restored));
  const [showCode, setShowCode] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<"blocks" | "code">("blocks");
  const [kernelUrl, setKernelUrl] = useState(
    readSetting("blockc.kernel", "/linux/bzImage")
  );
  const [initrdUrl, setInitrdUrl] = useState(
    readSetting("blockc.initrd", "/linux/rootfs.cpio.gz")
  );
  const [repository, setRepository] = useState(
    readSetting("blockc.repository")
  );
  const [selectedSources, setSelectedSources] = useState<
    Record<string, string>
  >({});
  const [artifact, setArtifact] = useState<Uint8Array | null>(null);
  const onChange = useCallback((next: WorkspaceSnapshot) => {
    setSnapshot(next);
    setSaved(false);
  }, []);
  const log = useCallback(
    (text: string) => setLogs(prev => [...prev, text].slice(-200)),
    []
  );
  useEffect(() => {
    fetch("/api/blockc/config")
      .then(r => (r.ok ? r.json() : null))
      .then(c => {
        if (c?.repository && !readSetting("blockc.repository"))
          setRepository(c.repository);
      })
      .catch(() => {});
    return () => builder.current?.dispose();
  }, []);
  const save = useCallback(() => {
    const p: ProjectFile = {
      format: "blockc",
      version: 1,
      name,
      target,
      extensions,
      xml: workspace.current?.save() || snapshot.xml,
    };
    try {
      localStorage.setItem(STORAGE, JSON.stringify(p));
      setSaved(true);
      toast.success("이 기기에 프로젝트를 저장했습니다.");
    } catch {
      toast.error("저장 공간이 부족합니다. 프로젝트를 내보내 주세요.");
    }
  }, [name, target, extensions, snapshot.xml]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        save();
      }
      if (event.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [save]);
  function download(filename: string, content: string | Uint8Array) {
    if (typeof content === "string" && (window as any).ReactNativeWebView) {
      (window as any).ReactNativeWebView.postMessage(
        JSON.stringify({ type: "blockc:export", filename, content })
      );
      return;
    }
    const blob = new Blob(
      [typeof content === "string" ? content : new Uint8Array(content)],
      {
        type:
          typeof content === "string"
            ? "text/plain;charset=utf-8"
            : "application/octet-stream",
      }
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function exportProject() {
    download(
      `${name}.blockc`,
      JSON.stringify(
        {
          format: "blockc",
          version: 1,
          name,
          target,
          extensions,
          xml: workspace.current?.save() || snapshot.xml,
        },
        null,
        2
      )
    );
  }
  async function importProject(file?: File) {
    if (!file) return;
    try {
      if (file.size > 2_000_000)
        throw new Error("파일 크기는 2MB 이하여야 합니다.");
      const p = parseProject(await file.text());
      workspace.current?.load(p.xml);
      setName(String(p.name || "가져온 프로젝트").slice(0, 80));
      setTarget(p.target);
      setExtensions(p.extensions);
      toast.success("프로젝트를 가져왔습니다.");
    } catch (e) {
      toast.error((e as Error).message);
    }
    if (fileInput.current) fileInput.current.value = "";
  }
  function openExample(example: "hello" | "pointer" | "psp") {
    if (
      snapshot.blockCount > 0 &&
      !saved &&
      !window.confirm(
        "저장하지 않은 변경 사항을 예제로 바꿀까요? 먼저 저장하려면 취소하세요."
      )
    )
      return;
    workspace.current?.reset(example);
    setName(
      example === "psp"
        ? "PSP Hello World"
        : example === "hello"
          ? "Hello, BlockC"
          : "포인터로 시작하기"
    );
    setTarget(example === "psp" ? "psp" : "linux");
    if (example === "psp")
      setExtensions(prev => [...new Set([...prev, "pspdev"])]);
    setModal(null);
  }
  function githubUrl(workflow = "ci.yml") {
    return /^[-\w.]+\/[-\w.]+$/.test(repository)
      ? `https://github.com/${repository}/actions/workflows/${workflow}`
      : null;
  }
  async function build() {
    if (snapshot.diagnostics.some(d => d.severity === "error")) {
      setTerminalTab("problems");
      toast.error("먼저 코드 진단 오류를 해결해 주세요.");
      return;
    }
    if (!snapshot.code.trim()) return;
    if (target === "psp") {
      setModal("github");
      return;
    }
    setBuilding(true);
    setArtifact(null);
    setTerminalTab("output");
    setLogs([]);
    setBuildState("Linux 부팅");
    try {
      if (!builder.current || builder.current.state === "error") {
        builder.current?.dispose();
        builder.current = new BrowserLinuxBuilder();
      }
      if (builder.current.state !== "ready")
        await builder.current.boot({ kernelUrl, initrdUrl, onLog: log });
      setBuildState("컴파일 중");
      const result = await builder.current.build(snapshot.code);
      log(`프로그램 종료 코드: ${result.exitCode}`);
      setBuildState(result.success ? "빌드 완료" : "빌드 실패");
      if (result.artifact) setArtifact(result.artifact);
      result.success
        ? toast.success("Linux에서 컴파일과 실행을 완료했습니다.")
        : toast.error(`프로그램 종료 코드: ${result.exitCode}`);
    } catch (e) {
      log((e as Error).message);
      setBuildState("설정 필요");
      toast.error("Linux 빌드 환경을 확인해 주세요.");
    } finally {
      setBuilding(false);
    }
  }
  const errors = snapshot.diagnostics.filter(
    d => d.severity === "error"
  ).length;
  const extensionCatalog = [
    {
      id: "pspdev",
      name: "PSPDEV",
      kind: "sdk",
      description:
        "PlayStation Portable를 위한 첫 번째 SDK. 화면 출력, 대기, 종료 블록을 추가합니다.",
      icon: <Cpu size={28} />,
      detail: "PSP · EBOOT.PBP",
      color: "violet",
    },
    {
      id: "stdio",
      name: "stdio.h",
      kind: "include",
      description:
        "표준 입출력 헤더를 프로젝트에 추가합니다. printf 기반 출력 블록과 함께 사용하세요.",
      icon: <Terminal size={28} />,
      detail: "C 표준 라이브러리",
      color: "mint",
    },
    {
      id: "stdlib",
      name: "stdlib.h",
      kind: "include",
      description:
        "메모리·유틸리티 함수용 C 표준 헤더를 추가합니다. include 블록으로 선택할 수 있습니다.",
      icon: <Code2 size={28} />,
      detail: "C 표준 라이브러리",
      color: "blue",
    },
    {
      id: "math",
      name: "math.h",
      kind: "include",
      description:
        "수학 함수용 헤더를 추가합니다. 링크 옵션은 선택한 빌드 타깃에서 설정하세요.",
      icon: <Plus size={28} />,
      detail: "C 표준 라이브러리",
      color: "orange",
    },
  ];
  return (
    <div className="blockc-app">
      <header className="app-header">
        <a className="brand" href="/" aria-label="BlockC 홈">
          <span className="brand-symbol">
            <Blocks size={24} strokeWidth={2.4} />
          </span>
          <span>
            Block<span className="brand-c">C</span>
          </span>
          <span className="beta-badge">BETA</span>
        </a>
        <div className="header-divider" />
        <div className="project-name">
          <input
            aria-label="프로젝트 이름"
            value={name}
            onChange={e => {
              setName(e.target.value);
              setSaved(false);
            }}
            maxLength={80}
          />
          <span
            className={`save-dot ${saved ? "is-saved" : ""}`}
            title={saved ? "기기에 저장됨" : "저장되지 않은 변경"}
          />
        </div>
        <div className="header-actions">
          <button
            className="text-button help-header"
            onClick={() => setModal("help")}
          >
            <BookOpen size={15} /> 가이드
          </button>
          <button className="text-button" onClick={save}>
            <Save size={15} />
            <span>저장</span>
          </button>
          <button className="github-button" onClick={() => setModal("github")}>
            <Github size={16} />
            <span>GitHub 빌드</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </header>
      <div className="ide-body">
        <nav className="activity-bar" aria-label="작업 영역">
          <IconButton
            label="프로젝트"
            active
            onClick={() => setModal("examples")}
          >
            <FolderOpen size={22} />
          </IconButton>
          <IconButton
            label="커넥터"
            active={mode === "connectors"}
            onClick={() =>
              setMode(mode === "connectors" ? "blocks" : "connectors")
            }
          >
            <Link2 size={22} />
          </IconButton>
          <IconButton label="확장 블록" onClick={() => setModal("extensions")}>
            <Puzzle size={22} />
          </IconButton>
          <IconButton label="GitHub Actions" onClick={() => setModal("github")}>
            <Github size={22} />
          </IconButton>
          <div className="activity-spacer" />
          <IconButton label="사용 가이드" onClick={() => setModal("help")}>
            <CircleHelp size={21} />
          </IconButton>
          <IconButton label="빌드 설정" onClick={() => setModal("settings")}>
            <Settings2 size={21} />
          </IconButton>
          <span className="profile-avatar">BC</span>
        </nav>
        <aside className="project-sidebar">
          <div className="sidebar-title">
            프로젝트
            <IconButton
              label="예제 프로젝트 열기"
              onClick={() => setModal("examples")}
            >
              <Plus size={16} />
            </IconButton>
          </div>
          <button
            className="project-folder"
            onClick={() => setModal("examples")}
          >
            <ChevronDown size={13} />
            <FolderOpen size={16} />
            <span>{name}</span>
          </button>
          <button
            className="file-item selected"
            onClick={() => {
              setShowCode(true);
              setMobilePanel("code");
            }}
          >
            <FileCode2 size={16} />
            <span>main.c</span>
            <span className="file-generated">C</span>
          </button>
          <button className="file-item" onClick={exportProject}>
            <Blocks size={16} />
            <span>project.blockc</span>
          </button>
          <div className="sidebar-section-title">빌드 타깃</div>
          <button className="target-card" onClick={() => setModal("settings")}>
            <span className="target-icon">
              <Cpu size={20} />
            </span>
            <div>
              <b>{target === "linux" ? "WASM Linux" : "PSPDEV"}</b>
              <small>
                {target === "linux"
                  ? "브라우저 샌드박스"
                  : "GitHub 교차 컴파일"}
              </small>
            </div>
            <ChevronRight size={14} />
          </button>
          <div className="sidebar-section-title">
            확장 블록
            <button
              aria-label="확장 추가"
              onClick={() => setModal("extensions")}
            >
              <Plus size={14} />
            </button>
          </div>
          {extensions.includes("pspdev") && (
            <button
              className="extension-item"
              onClick={() => setModal("extensions")}
            >
              <span className="ext-mini violet">
                <Cpu size={14} />
              </span>
              <span>PSPDEV</span>
              <span className="kind-badge">SDK</span>
            </button>
          )}
          {extensions
            .filter(e => e !== "pspdev")
            .map(e => (
              <button
                className="extension-item"
                key={e}
                onClick={() => setModal("extensions")}
              >
                <span className="ext-mini mint">
                  <Code2 size={14} />
                </span>
                <span>{e}.h</span>
                <span className="kind-badge">INC</span>
              </button>
            ))}
          <button
            className="add-extension"
            onClick={() => setModal("extensions")}
          >
            <Plus size={14} />
            확장 추가
          </button>
          <div className="sidebar-bottom">
            <div className="local-label">
              <span className="status-dot" />
              로컬 작업 공간
            </div>
            <p>
              C를 만드는 가장
              <br />
              직관적인 연결.
            </p>
            <button onClick={() => setModal("help")}>
              BlockC 알아보기 <ChevronRight size={12} />
            </button>
          </div>
        </aside>
        <main className="main-ide">
          <div className="workspace-toolbar">
            <div className="editor-tabs">
              <button
                className={mode === "blocks" ? "active" : ""}
                onClick={() => {
                  setMode("blocks");
                  setMobilePanel("blocks");
                }}
              >
                <Blocks size={15} />
                블록<span className="tab-count">{snapshot.blockCount}</span>
              </button>
              <button
                className={mode === "connectors" ? "active" : ""}
                onClick={() => {
                  setMode("connectors");
                  setMobilePanel("blocks");
                }}
              >
                <Link2 size={15} />
                커넥터
                {snapshot.connectors.length > 0 && (
                  <span className="tab-count">
                    {snapshot.connectors.length}
                  </span>
                )}
              </button>
              <button
                className={`mobile-code-tab ${mobilePanel === "code" ? "active" : ""}`}
                onClick={() => setMobilePanel("code")}
              >
                <Code2 size={15} />
                코드
              </button>
            </div>
            <div className="run-controls">
              <label className="target-select">
                <Cpu size={14} />
                <select
                  aria-label="빌드 타깃 선택"
                  value={target}
                  onChange={e => {
                    setTarget(e.target.value as Target);
                    setSaved(false);
                  }}
                >
                  <option value="linux">WASM Linux</option>
                  <option value="psp">PSPDEV</option>
                </select>
              </label>
              <button
                className="run-button"
                onClick={build}
                disabled={building}
              >
                {building ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Play size={14} fill="currentColor" />
                )}
                <span>{building ? "빌드 중" : "빌드 & 실행"}</span>
              </button>
              {building && (
                <IconButton
                  label="빌드 중지"
                  onClick={() => {
                    builder.current?.stop();
                  }}
                >
                  <X size={16} />
                </IconButton>
              )}
            </div>
          </div>
          <div
            className={`editor-split ${!showCode ? "code-hidden" : ""} mobile-${mobilePanel}`}
          >
            <section className="block-editor">
              <div className="canvas-caption">
                <span>
                  <span className="tiny-dot" />
                  SCRATCH BLOCKS · C
                </span>
                <button onClick={() => setModal("examples")}>
                  예제 불러오기 <ChevronDown size={12} />
                </button>
              </div>
              <div
                className={`scratch-host ${mode === "connectors" ? "concealed" : ""}`}
              >
                <ScratchWorkspace
                  ref={workspace}
                  onChange={onChange}
                  enabledExtensions={extensions}
                  target={target}
                  initialXml={restored?.xml}
                />
              </div>
              {mode === "connectors" && (
                <div className="connector-panel">
                  <div className="connector-heading">
                    <div className="connector-icon">
                      <Link2 size={25} />
                    </div>
                    <h2>값의 시작점을 연결하세요.</h2>
                    <p>
                      포인터와 원본 변수의 관계를 블록 ID로 추적합니다.
                      <br />
                      이름이 바뀌어도 연결은 유지됩니다.
                    </p>
                  </div>
                  <div className="connector-list">
                    {snapshot.connectors.length ? (
                      snapshot.connectors.map(c => (
                        <div
                          className={`connector-card ${c.valid ? "" : "invalid"}`}
                          key={c.pointerId}
                        >
                          <div className="connection-row">
                            <span className="connection-node">
                              <Link2 size={15} />
                              <b>{c.pointerName}</b>
                              <small>{c.type} *</small>
                            </span>
                            <span className="connection-line" />
                            <span className="connection-node source">
                              <b>{c.sourceName || "연결되지 않음"}</b>
                              <small>원본</small>
                            </span>
                          </div>
                          <div className="connection-actions">
                            <select
                              aria-label={`${c.pointerName} 원본 변수`}
                              value={selectedSources[c.pointerId] ?? c.sourceId}
                              onChange={e =>
                                setSelectedSources(prev => ({
                                  ...prev,
                                  [c.pointerId]: e.target.value,
                                }))
                              }
                            >
                              <option value="">원본 변수 선택</option>
                              {snapshot.variables.map(v => (
                                <option key={v.id} value={v.id}>
                                  {v.name} · {v.type}
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={() => {
                                try {
                                  const id =
                                    selectedSources[c.pointerId] ?? c.sourceId;
                                  if (!id)
                                    throw new Error(
                                      "원본 변수를 선택해 주세요."
                                    );
                                  workspace.current?.connect(c.pointerId, id);
                                  toast.success("커넥터를 연결했습니다.");
                                } catch (e) {
                                  toast.error((e as Error).message);
                                }
                              }}
                            >
                              <Link2 size={13} />
                              연결
                            </button>
                            <IconButton
                              label="연결 해제"
                              onClick={() =>
                                workspace.current?.disconnect(c.pointerId)
                              }
                            >
                              <Unplug size={15} />
                            </IconButton>
                          </div>
                          <button
                            className="jump-block"
                            onClick={() => {
                              setMode("blocks");
                              workspace.current?.highlight(c.pointerId);
                            }}
                          >
                            블록에서 보기 <ChevronRight size={12} />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="empty-connectors">
                        포인터 블록을 추가하면 연결이 여기에 나타납니다.
                        <button
                          onClick={() => {
                            setMode("blocks");
                            workspace.current?.selectCategory("포인터");
                          }}
                        >
                          포인터 블록 열기
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div className="canvas-tools">
                <div>
                  <IconButton
                    label="실행 취소"
                    onClick={() => workspace.current?.undo()}
                  >
                    <Undo2 size={16} />
                  </IconButton>
                  <IconButton
                    label="다시 실행"
                    onClick={() => workspace.current?.redo()}
                  >
                    <Redo2 size={16} />
                  </IconButton>
                </div>
                <div>
                  <IconButton
                    label="축소"
                    onClick={() => workspace.current?.zoom(-1)}
                  >
                    <ZoomOut size={16} />
                  </IconButton>
                  <span>확대/축소</span>
                  <IconButton
                    label="확대"
                    onClick={() => workspace.current?.zoom(1)}
                  >
                    <ZoomIn size={16} />
                  </IconButton>
                  <i />
                  <IconButton
                    label="블록 중앙 정렬"
                    onClick={() => workspace.current?.center()}
                  >
                    <Maximize2 size={15} />
                  </IconButton>
                </div>
              </div>
            </section>
            {showCode && (
              <aside className="code-panel">
                <div className="code-panel-header">
                  <span>
                    <FileCode2 size={15} />
                    main.c<span className="auto-badge">자동 생성</span>
                  </span>
                  <div>
                    <IconButton
                      label="C 소스 복사"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(snapshot.code)
                          .then(() => toast.success("C 소스를 복사했습니다."))
                          .catch(() => toast.error("복사를 허용해 주세요."))
                      }
                    >
                      <Copy size={14} />
                    </IconButton>
                    <IconButton
                      label="C 소스 다운로드"
                      onClick={() => download("main.c", snapshot.code)}
                    >
                      <Download size={15} />
                    </IconButton>
                    <IconButton
                      label="코드 패널 숨기기"
                      onClick={() => setShowCode(false)}
                    >
                      <PanelRightClose size={15} />
                    </IconButton>
                  </div>
                </div>
                <div className="source-scroll">
                  <SourceCode
                    code={snapshot.code || "// 블록을 불러오는 중…"}
                  />
                </div>
                <div className="code-footer">
                  <span>
                    <span className="status-dot" />
                    {errors ? `${errors}개 오류` : "블록과 실시간 동기화"}
                  </span>
                  <span>C</span>
                </div>
              </aside>
            )}
            {!showCode && (
              <button
                className="reopen-code"
                onClick={() => setShowCode(true)}
                aria-label="코드 패널 열기"
              >
                <Code2 size={18} />
              </button>
            )}
          </div>
          <section className="terminal-panel">
            <div className="terminal-header">
              <div>
                <button
                  className={terminalTab === "output" ? "active" : ""}
                  onClick={() => setTerminalTab("output")}
                >
                  <Terminal size={14} />
                  터미널
                </button>
                <button
                  className={terminalTab === "problems" ? "active" : ""}
                  onClick={() => setTerminalTab("problems")}
                >
                  문제
                  <span
                    className={`problem-count ${errors ? "has-errors" : ""}`}
                  >
                    {snapshot.diagnostics.length}
                  </span>
                </button>
              </div>
              <span className="build-status">
                <span className={`status-dot ${building ? "working" : ""}`} />
                {buildState}
              </span>
              <div className="terminal-actions">
                {artifact && (
                  <button onClick={() => download("program", artifact)}>
                    <Download size={13} />
                    실행 파일
                  </button>
                )}
                <button onClick={() => setLogs([])}>지우기</button>
                <IconButton
                  label="빌드 환경 설정"
                  onClick={() => setModal("settings")}
                >
                  <Settings2 size={14} />
                </IconButton>
              </div>
            </div>
            <div className="terminal-content" aria-live="polite">
              {terminalTab === "output" ? (
                <>
                  <div className="terminal-prompt">
                    <span>blockc</span>
                    <span className="terminal-path">
                      ~/projects/{target === "psp" ? "psp" : "hello-c"}
                    </span>
                    <b>$</b> {building ? "build main.c" : "ready"}
                  </div>
                  {logs.map((line, i) => (
                    <pre
                      key={i}
                      className={
                        /실패|오류|필요|error|not found/i.test(line)
                          ? "log-error"
                          : ""
                      }
                    >
                      {line}
                    </pre>
                  ))}
                  {!building && (
                    <div className="terminal-tip">
                      <span>i</span> WASM Linux 실행에는 커널과 컴파일러
                      이미지가 필요합니다.{" "}
                      <button onClick={() => setModal("settings")}>
                        환경 설정 <ChevronRight size={11} />
                      </button>
                    </div>
                  )}
                </>
              ) : snapshot.diagnostics.length ? (
                snapshot.diagnostics.map((d, i) => (
                  <button
                    className={`diagnostic ${d.severity}`}
                    key={i}
                    onClick={() => {
                      setMode("blocks");
                      if (d.blockId) workspace.current?.highlight(d.blockId);
                    }}
                  >
                    {d.severity === "error" ? "오류" : "주의"} · {d.message}
                    <ChevronRight size={12} />
                  </button>
                ))
              ) : (
                <div className="no-errors">
                  <Check size={15} /> 코드 생성 진단에 문제가 없습니다.
                </div>
              )}
            </div>
          </section>
        </main>
      </div>
      <footer className="statusbar">
        <span>
          <GitBranch size={12} />
          로컬 프로젝트
        </span>
        <span>
          <Check size={12} /> {errors ? `${errors}개 오류` : "C 생성기 준비됨"}
        </span>
        <div />
        <button onClick={() => setModal("settings")}>
          <Cpu size={12} />
          {target === "linux" ? "WASM Linux · 32-bit" : "PSP · MIPS"}
        </button>
        <span className="desktop-status">UTF-8</span>
        <button onClick={() => setModal("help")}>
          <Smartphone size={12} />
          Expo iOS
        </button>
        <span>BlockC 0.1</span>
      </footer>
      <input
        ref={fileInput}
        type="file"
        accept=".blockc,.json"
        hidden
        onChange={e => importProject(e.target.files?.[0])}
      />
      {modal === "extensions" && (
        <Modal
          title="확장 블록"
          caption="C의 가능성을 블록으로 넓혀보세요."
          onClose={() => setModal(null)}
        >
          <div className="extension-filters">
            <div>
              {(["all", "sdk", "include"] as const).map(k => (
                <button
                  className={extFilter === k ? "active" : ""}
                  onClick={() => setExtFilter(k)}
                  key={k}
                >
                  {k === "all" ? "전체" : k === "sdk" ? "SDK" : "include"}
                </button>
              ))}
            </div>
            <label>
              <Search size={15} />
              <input
                placeholder="확장 검색"
                value={extSearch}
                onChange={e => setExtSearch(e.target.value)}
              />
            </label>
          </div>
          <div className="extension-grid">
            {extensionCatalog
              .filter(
                e =>
                  (extFilter === "all" || extFilter === e.kind) &&
                  e.name.toLowerCase().includes(extSearch.toLowerCase())
              )
              .map(e => (
                <article className="extension-card" key={e.id}>
                  <div className={`extension-card-icon ${e.color}`}>
                    {e.icon}
                  </div>
                  <div className="extension-title">
                    <h3>{e.name}</h3>
                    <span className="kind-badge">
                      {e.kind === "sdk" ? "SDK" : "include"}
                    </span>
                  </div>
                  <p>{e.description}</p>
                  <small>{e.detail}</small>
                  <button
                    className={extensions.includes(e.id) ? "installed" : ""}
                    onClick={() => {
                      setExtensions(prev =>
                        prev.includes(e.id)
                          ? prev.filter(id => id !== e.id)
                          : [...prev, e.id]
                      );
                      setSaved(false);
                    }}
                  >
                    {extensions.includes(e.id) ? (
                      <>
                        <Check size={14} />
                        추가됨 · 제거
                      </>
                    ) : (
                      <>
                        <Plus size={14} />
                        프로젝트에 추가
                      </>
                    )}
                  </button>
                </article>
              ))}
          </div>
          <div className="modal-note">
            SDK는 타깃·빌드 도구를, include는 C 헤더를 추가합니다. PSPDEV 블록은
            PSP 타깃에서 빌드하세요.
          </div>
        </Modal>
      )}
      {modal === "settings" && (
        <Modal
          title="빌드 환경 설정"
          caption="브라우저 Linux와 원격 교차 컴파일을 구분해서 설정합니다."
          onClose={() => setModal(null)}
        >
          <div className="settings-form">
            <label>
              빌드 타깃
              <select
                value={target}
                onChange={e => {
                  setTarget(e.target.value as Target);
                  setSaved(false);
                }}
              >
                <option value="linux">WASM Linux (v86 + C 컴파일러)</option>
                <option value="psp">PSPDEV (GitHub Actions)</option>
              </select>
            </label>
            <div className="settings-section">
              <Cpu size={18} />
              <b>WASM Linux 이미지</b>
              <p>
                저장소의 Linux 이미지 워크플로에서 만든 커널과 rootfs를
                설치합니다. 아직 이미지가 없으면 브라우저 빌드는 실행되지
                않습니다.
              </p>
            </div>
            <label>
              커널 URL
              <input
                value={kernelUrl}
                onChange={e => setKernelUrl(e.target.value)}
                placeholder="/linux/bzImage"
              />
            </label>
            <label>
              Rootfs / initrd URL
              <input
                value={initrdUrl}
                onChange={e => setInitrdUrl(e.target.value)}
                placeholder="/linux/rootfs.cpio.gz"
              />
            </label>
            <label>
              GitHub 저장소
              <input
                value={repository}
                onChange={e => setRepository(e.target.value)}
                placeholder="owner/BlockC"
              />
            </label>
            <div className="settings-warning">
              v86는 32비트 Linux입니다. PSPDEV 교차 컴파일은 GitHub Linux
              컨테이너에서 실행합니다. iOS 실기기 앱 서명에는 Apple Developer
              설정이 필요합니다.
            </div>
            <button
              className="primary-modal-button"
              onClick={() => {
                localStorage.setItem("blockc.kernel", kernelUrl);
                localStorage.setItem("blockc.initrd", initrdUrl);
                localStorage.setItem("blockc.repository", repository);
                builder.current?.dispose();
                builder.current = null;
                toast.success("빌드 설정을 저장했습니다.");
                setModal(null);
              }}
            >
              설정 저장
            </button>
          </div>
        </Modal>
      )}
      {modal === "examples" && (
        <Modal
          title="프로젝트 열기"
          caption="예제로 시작하거나 기존 BlockC 파일을 이어서 편집하세요."
          onClose={() => setModal(null)}
        >
          <div className="example-list">
            <button onClick={() => openExample("pointer")}>
              <span className="example-symbol mint">
                <Link2 size={24} />
              </span>
              <div>
                <b>포인터로 시작하기</b>
                <p>원본 변수 → 포인터 → 값 출력</p>
              </div>
              <ChevronRight size={18} />
            </button>
            <button onClick={() => openExample("hello")}>
              <span className="example-symbol blue">
                <Terminal size={24} />
              </span>
              <div>
                <b>Hello, BlockC</b>
                <p>첫 번째 C 프로그램</p>
              </div>
              <ChevronRight size={18} />
            </button>
            <button onClick={() => openExample("psp")}>
              <span className="example-symbol violet">
                <Cpu size={24} />
              </span>
              <div>
                <b>PSP Hello World</b>
                <p>PSPDEV로 만드는 홈브루</p>
              </div>
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="project-file-actions">
            <button
              onClick={() => {
                fileInput.current?.click();
                setModal(null);
              }}
            >
              <Upload size={15} />
              프로젝트 가져오기
            </button>
            <button onClick={exportProject}>
              <Download size={15} />
              현재 프로젝트 내보내기
            </button>
          </div>
        </Modal>
      )}
      {modal === "github" && (
        <Modal
          title="GitHub에서 빌드"
          caption="웹, PSP, iOS를 각각의 Actions 워크플로로 빌드합니다."
          onClose={() => setModal(null)}
        >
          <div className="settings-form">
            <label>
              저장소
              <input
                value={repository}
                onChange={e => setRepository(e.target.value)}
                placeholder="owner/BlockC"
              />
            </label>
            <div className="github-workflows">
              {[
                {
                  name: "웹 앱",
                  file: "ci.yml",
                  caption: "TypeScript · 테스트 · 프로덕션 번들",
                  icon: <Code2 size={21} />,
                },
                {
                  name: "PSPDEV",
                  file: "pspdev.yml",
                  caption: "PSP 교차 컴파일 · EBOOT.PBP",
                  icon: <Cpu size={21} />,
                },
                {
                  name: "Expo iOS",
                  file: "ios.yml",
                  caption: "Xcode · 서명 없는 시뮬레이터 앱",
                  icon: <Smartphone size={21} />,
                },
                {
                  name: "WASM Linux 이미지",
                  file: "linux-image.yml",
                  caption: "32비트 Linux 커널 · C 컴파일러 rootfs",
                  icon: <Terminal size={21} />,
                },
              ].map(w => (
                <button
                  key={w.file}
                  onClick={() => {
                    const url = githubUrl(w.file);
                    if (!url) {
                      toast.error(
                        "owner/repository 형식으로 저장소를 입력해 주세요."
                      );
                      return;
                    }
                    localStorage.setItem("blockc.repository", repository);
                    window.open(url, "_blank", "noopener,noreferrer");
                  }}
                >
                  {w.icon}
                  <span>
                    <b>{w.name}</b>
                    <small>{w.caption}</small>
                  </span>
                  <ExternalLink size={15} />
                </button>
              ))}
            </div>
            <div className="github-source-tools">
              <button onClick={() => download("main.c", snapshot.code)}>
                <Download size={14} />
                현재 C 소스
              </button>
              <button
                onClick={() => {
                  const bytes = new TextEncoder().encode(snapshot.code);
                  let str = "";
                  bytes.forEach(b => (str += String.fromCharCode(b)));
                  navigator.clipboard
                    .writeText(btoa(str))
                    .then(() =>
                      toast.success(
                        "PSP 워크플로의 source_b64 입력에 붙여넣으세요."
                      )
                    )
                    .catch(() => toast.error("클립보드 권한이 필요합니다."));
                }}
              >
                <Copy size={14} />
                PSP 빌드 입력 복사
              </button>
            </div>
            <div className="modal-note">
              Actions 화면에서 Run workflow를 선택하세요. 현재 PSP 프로그램은
              복사한 값을 source_b64에 넣어 빌드합니다. 이 앱은 GitHub 토큰을
              보관하지 않으며 원격 빌드 성공을 임의로 표시하지 않습니다.
            </div>
          </div>
        </Modal>
      )}
      {modal === "help" && (
        <Modal
          title="블록에서 C까지"
          caption="BlockC를 사용하는 짧은 안내입니다."
          onClose={() => setModal(null)}
        >
          <div className="help-steps">
            <article>
              <span>01</span>
              <div>
                <h3>블록을 연결하세요.</h3>
                <p>
                  왼쪽 블록 카테고리에서 블록을 끌어와 main 함수에 넣으세요.
                  오른쪽에 C 소스가 바로 생성됩니다.
                </p>
              </div>
            </article>
            <article>
              <span>02</span>
              <div>
                <h3>포인터의 원본을 지정하세요.</h3>
                <p>
                  포인터 블록에서 원본 변수를 선택하거나 커넥터 탭에서
                  연결하세요. 원본은 이름 대신 블록 ID로 추적됩니다.
                </p>
              </div>
            </article>
            <article>
              <span>03</span>
              <div>
                <h3>타깃에 맞게 빌드하세요.</h3>
                <p>
                  Linux 이미지를 설정하면 WASM VM에서 컴파일합니다. PSP는 PSPDEV
                  확장을 추가하고 GitHub Actions로 빌드하세요.
                </p>
              </div>
            </article>
            <article>
              <span>04</span>
              <div>
                <h3>iPhone에서도 이어가세요.</h3>
                <p>
                  저장소의 Expo 앱에 배포된 웹 주소를 설정하면 같은 편집기를
                  열고 C 소스를 공유할 수 있습니다. 기기 내 저장은 웹과 앱에서
                  별개입니다.
                </p>
              </div>
            </article>
          </div>
          <div className="project-file-actions">
            <button onClick={() => setModal("examples")}>
              예제 열기 <ChevronRight size={14} />
            </button>
            <button onClick={exportProject}>
              <Download size={14} />
              프로젝트 내보내기
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
