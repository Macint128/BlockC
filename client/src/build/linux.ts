import type { V86 } from "v86";

export type LinuxBuilderState = "idle" | "booting" | "ready" | "building" | "error";
export interface LinuxBootOptions {
  kernelUrl?: string;
  initrdUrl?: string;
  onLog?: (text: string) => void;
}
export interface LinuxBuildResult {
  success: boolean;
  exitCode: number;
  output: string;
  /** A real ELF32 Linux executable, present only when guest compilation succeeded. */
  artifact?: Uint8Array;
}

const BOOT_TIMEOUT_MS = 240_000;
const BUILD_TIMEOUT_MS = 120_000;
const MAX_SOURCE_BYTES = 1_048_576;
const MAX_OUTPUT_BYTES = 65_536;
const MAX_LOG_CHARS = 131_072;
const MAX_ARTIFACT_BYTES = 16 * 1_048_576;
const INSTALL_HELP =
  "Linux 이미지 workflow artifact 설치 필요: GitHub Actions의 Linux image workflow를 수동 실행한 뒤 bzImage와 rootfs.cpio.gz를 client/public/linux/에 설치하세요. /v86/v86.wasm, seabios.bin, vgabios.bin도 확인하세요. 자세한 내용: docs/linux-build.md";

interface Operation<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}
interface BuildOperation extends Operation<LinuxBuildResult> {
  nonce: string;
  started: boolean;
  compiled: boolean;
  ending: boolean;
  output: string;
  outputBytes: number;
  decoder: TextDecoder;
}
interface Machine {
  vm: V86;
  initialized: boolean;
  closing: boolean;
  serial: (byte: number) => void;
  ready: () => void;
  downloadError: () => void;
  stopped: () => void;
}

function operation<T>(timeoutMs: number, timeout: () => void): Operation<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject, timer: setTimeout(timeout, timeoutMs) };
}
function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
function safeText(text: string): string {
  // Plain text only: remove terminal escape/control commands, never render as HTML.
  return text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
}
function assetUrl(value: string): string {
  const url = new URL(value, window.location.href);
  if (url.username || url.password || url.hash ||
      !(url.protocol === "https:" || (url.protocol === "http:" && url.origin === window.location.origin))) {
    throw new Error("Linux 이미지 URL은 같은 출처의 HTTP(S) 또는 HTTPS 주소여야 하며 인증 정보와 fragment를 포함할 수 없습니다.");
  }
  return url.href;
}
async function loadAsset(url: string, limit: number, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal, credentials: "omit", redirect: "error" });
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`);
  if (/text\/html/i.test(response.headers.get("content-type") ?? "")) {
    throw new Error(`${url}: 이미지 대신 HTML이 반환되었습니다`);
  }
  const declared = Number(response.headers.get("content-length"));
  if (declared > limit) throw new Error(`${url}: 이미지 크기 제한 초과`);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error(`${url}: 이미지 크기 제한 초과`);
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  if (!size) throw new Error(`${url}: 빈 이미지`);
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes.buffer;
}
function checkImages(wasm: ArrayBuffer, kernel: ArrayBuffer, initrd: ArrayBuffer): void {
  const w = new Uint8Array(wasm), k = new Uint8Array(kernel), r = new Uint8Array(initrd);
  if (w[0] !== 0 || w[1] !== 97 || w[2] !== 115 || w[3] !== 109) throw new Error("v86.wasm 형식 오류");
  if (k.length < 0x210 || String.fromCharCode(...k.slice(0x202, 0x206)) !== "HdrS") throw new Error("32비트 bzImage 형식 오류");
  if (r[0] !== 0x1f || r[1] !== 0x8b) throw new Error("rootfs.cpio.gz gzip 형식 오류");
}

/** Browser-only WASM x86 VM. No compilation service, network relay, or credentials. */
export class BrowserLinuxBuilder {
  private currentState: LinuxBuilderState = "idle";
  private disposed = false;
  private generation = 0;
  private machine?: Machine;
  private abort?: AbortController;
  private bootOperation?: Operation<void>;
  private buildOperation?: BuildOperation;
  private onLog?: (text: string) => void;
  private logChars = 0;
  private pendingLog = "";
  private logTimer?: ReturnType<typeof setTimeout>;
  private serialLine = "";
  private bootDecoder = new TextDecoder();

  get state(): LinuxBuilderState { return this.currentState; }

  boot(options: LinuxBootOptions = {}): Promise<void> {
    if (this.disposed) return Promise.reject(new Error("이미 폐기된 Linux 빌더입니다."));
    if (this.currentState !== "idle" && this.currentState !== "error") {
      return Promise.reject(new Error("Linux 빌더가 이미 실행 중입니다. stop() 후 다시 부팅하세요."));
    }
    if (typeof window === "undefined") return Promise.reject(new Error("Linux WASM 빌더는 브라우저에서만 사용할 수 있습니다."));
    this.currentState = "booting";
    this.onLog = options.onLog;
    this.logChars = 0;
    this.serialLine = "";
    this.bootDecoder = new TextDecoder();
    const generation = ++this.generation;
    this.abort = new AbortController();
    const signal = this.abort.signal;
    const task = operation<void>(BOOT_TIMEOUT_MS, () => this.fail(new Error(`Linux 부팅 시간 초과. ${INSTALL_HELP}`)));
    this.bootOperation = task;
    this.log("실제 32비트 Linux VM 이미지를 불러오는 중…\n");
    void (async () => {
      try {
        const urls = ["/v86/v86.wasm", options.kernelUrl ?? "/linux/bzImage", options.initrdUrl ?? "/linux/rootfs.cpio.gz", "/v86/seabios.bin", "/v86/vgabios.bin"].map(assetUrl);
        const [wasm, kernel, initrd, bios, vgaBios] = await Promise.all(urls.map((url, index) =>
          loadAsset(url, [32, 32, 128, 1, 1][index] * 1_048_576, signal)));
        checkImages(wasm, kernel, initrd);
        const module = await WebAssembly.compile(wasm);
        const { V86: Emulator } = await import("v86");
        if (this.generation !== generation) return;
        const vm = new Emulator({
          wasm_path: urls[0],
          wasm_fn: async (imports) => {
            try { return (await WebAssembly.instantiate(module, imports)).exports; }
            catch (error) {
              if (this.generation === generation) this.fail(new Error(`WebAssembly 초기화 실패: ${asError(error).message}`));
              // v86's constructor has no rejection handler for wasm_fn. Do not let
              // that detached upstream promise produce an unhandled rejection.
              return await new Promise<WebAssembly.Exports>(() => undefined);
            }
          },
          memory_size: 256 * 1_048_576,
          vga_memory_size: 2 * 1_048_576,
          bios: { buffer: bios },
          vga_bios: { buffer: vgaBios },
          bzimage: { buffer: kernel },
          initrd: { buffer: initrd },
          filesystem: {},
          cmdline: "console=ttyS0,115200 rdinit=/init tsc=reliable random.trust_cpu=on mitigations=off acpi=off noapic pci=conf1 panic=0",
          autostart: false,
          disable_keyboard: true,
          disable_mouse: true,
          disable_speaker: true,
          serial_console: { type: "none" },
          // Intentionally no net_device, relay URL, modem, or network adapter.
          // The supplied kernel also has no IP stack or NIC drivers.
        });
        const machine: Machine = {
          vm, initialized: false, closing: false,
          serial: (byte) => { if (this.generation === generation) this.receiveByte(byte); },
          ready: () => {
            machine.initialized = true;
            vm.remove_listener("emulator-ready", machine.ready);
            if (machine.closing || this.generation !== generation) { this.destroyMachine(machine); return; }
            void vm.run().catch((error) => { if (this.generation === generation) this.fail(asError(error)); });
          },
          downloadError: () => { if (this.generation === generation) this.fail(new Error(INSTALL_HELP)); },
          stopped: () => {
            if (!machine.closing && this.generation === generation) this.fail(new Error("Linux VM이 예기치 않게 중지되었습니다. 다시 부팅하세요."));
          },
        };
        this.machine = machine;
        vm.add_listener("serial0-output-byte", machine.serial);
        vm.add_listener("emulator-ready", machine.ready);
        vm.add_listener("download-error", machine.downloadError);
        vm.add_listener("emulator-stopped", machine.stopped);
      } catch (error) {
        if (this.generation === generation) this.fail(new Error(`${asError(error).message}\n${INSTALL_HELP}`));
      }
    })();
    return task.promise;
  }

  build(source: string): Promise<LinuxBuildResult> {
    if (this.disposed || this.currentState !== "ready" || !this.machine) {
      return Promise.reject(new Error("Linux 부팅이 완료된 뒤 빌드하세요."));
    }
    const bytes = new TextEncoder().encode(source);
    if (bytes.length > MAX_SOURCE_BYTES) return Promise.reject(new Error("C 소스는 UTF-8 기준 1 MiB 이하여야 합니다."));
    const random = new Uint8Array(16);
    crypto.getRandomValues(random);
    const nonce = Array.from(random, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const generation = this.generation;
    const vm = this.machine.vm;
    this.currentState = "building";
    const task: BuildOperation = {
      ...operation<LinuxBuildResult>(BUILD_TIMEOUT_MS, () => this.fail(new Error("Linux 빌드 시간 초과. VM을 중지했습니다. 다시 부팅하세요."))),
      nonce, started: false, compiled: false, ending: false,
      output: "", outputBytes: 0, decoder: new TextDecoder(),
    };
    this.buildOperation = task;
    void (async () => {
      try {
        // The entire source is bytes in 9p, never shell text or serial input.
        await vm.create_file("main.c", bytes);
        if (this.generation !== generation || this.buildOperation !== task) return;
        vm.serial0_send(`blockc-build ${nonce}\n`);
      } catch (error) { if (this.generation === generation) this.fail(asError(error)); }
    })();
    return task.promise;
  }

  /** Cancel outstanding promises and destroy the VM, rather than merely pause it. */
  stop(): void {
    this.shutdown(new Error("Linux VM 실행이 중지되었습니다."));
    this.currentState = "idle";
  }
  dispose(): void {
    this.stop();
    this.disposed = true;
    this.onLog = undefined;
  }

  private receiveByte(byte: number): void {
    const char = String.fromCharCode(byte & 255);
    if (char === "\r") return;
    if (char !== "\n") {
      if (this.serialLine.length < 4096) this.serialLine += char;
      return;
    }
    const line = this.serialLine;
    this.serialLine = "";
    if (this.currentState === "booting") {
      this.log(safeText(this.bootDecoder.decode(Uint8Array.from(line + "\n", (c) => c.charCodeAt(0)), { stream: true })));
      if (line === "BLOCKC_READY" && this.bootOperation) {
        const task = this.bootOperation;
        this.bootOperation = undefined;
        clearTimeout(task.timer);
        this.currentState = "ready";
        this.flushLog();
        task.resolve();
      } else if (line.startsWith("BLOCKC_BOOT_ERROR:")) {
        this.fail(new Error(`${line}\n${INSTALL_HELP}`));
      }
      return;
    }
    const task = this.buildOperation;
    if (!task || task.ending) return;
    if (line === `BLOCKC_BUILD_BEGIN:${task.nonce}`) { task.started = true; return; }
    if (!task.started) return;
    if (line === `BLOCKC_BUILD_COMPILED:${task.nonce}`) { task.compiled = true; return; }
    const prefix = `BLOCKC_BUILD_OUT:${task.nonce}:`;
    if (line.startsWith(prefix)) {
      const encoded = line.slice(prefix.length);
      if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
        this.fail(new Error("Linux 출력 프로토콜 오류")); return;
      }
      const raw = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      if (task.outputBytes + raw.length > MAX_OUTPUT_BYTES + 256) {
        this.fail(new Error("Linux 출력 크기 제한 초과")); return;
      }
      task.outputBytes += raw.length;
      const text = safeText(task.decoder.decode(raw, { stream: true }));
      task.output += text;
      this.log(text);
      return;
    }
    const end = `BLOCKC_BUILD_END:${task.nonce}:`;
    if (line.startsWith(end)) {
      const status = line.slice(end.length);
      if (!/^(?:0|[1-9][0-9]{0,2})$/.test(status) || Number(status) > 255) {
        this.fail(new Error("Linux 종료 상태 프로토콜 오류")); return;
      }
      task.ending = true;
      const tail = safeText(task.decoder.decode());
      task.output += tail;
      this.log(tail);
      void this.finishBuild(task, Number(status));
    }
  }

  private async finishBuild(task: BuildOperation, exitCode: number): Promise<void> {
    const generation = this.generation;
    try {
      let artifact: Uint8Array | undefined;
      if (task.compiled && this.machine) {
        const file = await this.machine.vm.read_file("program");
        if (!file || file.length < 20 || file.length > MAX_ARTIFACT_BYTES ||
            file[0] !== 0x7f || file[1] !== 69 || file[2] !== 76 || file[3] !== 70 ||
            file[4] !== 1 || file[5] !== 1 || file[18] !== 3 || file[19] !== 0) {
          throw new Error("게스트 컴파일 결과가 유효한 ELF32 i386 실행 파일이 아닙니다.");
        }
        artifact = new Uint8Array(file);
      }
      if (this.generation !== generation || this.buildOperation !== task) return;
      if (exitCode === 0 && !artifact) throw new Error("게스트가 성공 상태를 보냈지만 실제 컴파일 결과가 없습니다.");
      clearTimeout(task.timer);
      this.buildOperation = undefined;
      this.currentState = "ready";
      this.flushLog();
      task.resolve({ success: exitCode === 0, exitCode, output: task.output, ...(artifact ? { artifact } : {}) });
    } catch (error) { if (this.generation === generation) this.fail(asError(error)); }
  }

  private log(text: string): void {
    if (!text || this.logChars >= MAX_LOG_CHARS) return;
    const bounded = text.slice(0, MAX_LOG_CHARS - this.logChars);
    this.logChars += bounded.length;
    this.pendingLog += bounded;
    if (!this.logTimer) this.logTimer = setTimeout(() => this.flushLog(), 32);
  }
  private flushLog(): void {
    if (this.logTimer) clearTimeout(this.logTimer);
    this.logTimer = undefined;
    const text = this.pendingLog;
    this.pendingLog = "";
    if (text) { try { this.onLog?.(text); } catch { /* UI callbacks cannot break VM control. */ } }
  }
  private fail(error: Error): void {
    this.log(`\n${safeText(error.message)}\n`);
    this.shutdown(error);
    this.currentState = "error";
  }
  private shutdown(reason: Error): void {
    ++this.generation;
    this.abort?.abort();
    this.abort = undefined;
    for (const task of [this.bootOperation, this.buildOperation]) {
      if (task) { clearTimeout(task.timer); task.reject(reason); }
    }
    this.bootOperation = undefined;
    this.buildOperation = undefined;
    this.serialLine = "";
    const machine = this.machine;
    this.machine = undefined;
    if (machine) {
      machine.closing = true;
      machine.vm.remove_listener("serial0-output-byte", machine.serial);
      machine.vm.remove_listener("download-error", machine.downloadError);
      machine.vm.remove_listener("emulator-stopped", machine.stopped);
      // destroy() accesses v86 internals that do not exist before emulator-ready.
      // Keep just the ready listener to dispose late initialization safely.
      if (machine.initialized) this.destroyMachine(machine);
    }
    this.flushLog();
  }
  private destroyMachine(machine: Machine): void {
    machine.vm.remove_listener("emulator-ready", machine.ready);
    void machine.vm.destroy().catch(() => undefined);
  }
}
