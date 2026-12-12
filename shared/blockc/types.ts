export type Target = "linux" | "psp";
export type CType = "int" | "float" | "char" | "void";
export interface Diagnostic {
  message: string;
  severity: "error" | "warning";
  blockId?: string;
}
export interface PointerConnector {
  pointerId: string;
  sourceId: string;
  pointerName: string;
  sourceName: string;
  type: string;
  valid: boolean;
}
export interface WorkspaceSnapshot {
  code: string;
  xml: string;
  blockCount: number;
  diagnostics: Diagnostic[];
  connectors: PointerConnector[];
  variables: { id: string; name: string; type: string }[];
}
export interface WorkspaceHandle {
  save(): string;
  load(xml: string): void;
  reset(example?: "hello" | "pointer" | "psp"): void;
  undo(): void;
  redo(): void;
  zoom(amount: number): void;
  center(): void;
  selectCategory(name: string): void;
  highlight(id: string): void;
  connect(pointerId: string, sourceId: string): void;
  disconnect(pointerId: string): void;
}
/** Immutable, renderer-independent tree; REF and SOURCE are declaration block IDs. */
export interface CBlock {
  id: string;
  type: string;
  fields?: Record<string, string>;
  inputs?: Record<string, CBlock | null>;
  next?: CBlock | null;
  disabled?: boolean;
}
export interface GeneratorOptions {
  target?: Target;
  enabledExtensions?: readonly string[];
}
