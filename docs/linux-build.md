# BlockC browser Linux builder

## Current validation status

The implementation and image recipe are present. The Buildroot image has **not been built or booted in this task**, so actual guest compilation and v86 compatibility remain pending. Standalone TypeScript checking, shell syntax checking, and Buildroot 2025.02.9 external-tree configuration were checked. There is no simulated successful build, bundled fake output, or fallback compiler service.

The manual **Linux image** workflow builds a real i686 Linux kernel and initramfs, then runs headless QEMU tests against that image. A successful workflow validates the guest in QEMU, not the browser's v86 implementation. Complete the browser checks below after installation.

## Install the image

1. In GitHub Actions, select **Linux image → Run workflow**. The workflow is manual-only, has read-only repository permissions, and does not create a public release or deploy anything.
2. Download `blockc-linux-i686-buildroot-2025.02.9` from the successful run. An artifact from a failed run may contain incomplete images or failure logs; do not install it as validated.
3. Verify the two image files against `SHA256SUMS` in the extracted directory with `sha256sum --check SHA256SUMS`.
4. Copy `bzImage` and `rootfs.cpio.gz` into `client/public/linux/`. Do not rename them. Serve binary files directly, not an SPA HTML fallback.
5. Confirm the separately prepared v86 assets exist at `client/public/v86/v86.wasm`, `seabios.bin`, and `vgabios.bin`. These correspond to the installed `v86@0.5.494` emulator. The npm package supplies WASM but not the BIOS files.

Expected HTTP URLs are `/linux/bzImage`, `/linux/rootfs.cpio.gz`, `/v86/v86.wasm`, `/v86/seabios.bin`, and `/v86/vgabios.bin`. Missing or invalid assets produce an actionable error containing **Linux 이미지 workflow artifact 설치 필요**. Custom kernel/initrd URLs must be same-origin HTTP(S) or HTTPS without credentials/fragments. External HTTPS hosts need CORS; redirects are intentionally refused. Requests omit credentials. No custom server credentials are needed.

## Frontend integration contract

```ts
import { BrowserLinuxBuilder } from "@/build/linux";

const builder = new BrowserLinuxBuilder();
try {
  await builder.boot({ onLog: text => appendPlainText(text) });
  const result = await builder.build(
    '#include <stdio.h>\nint main(void) { puts("Hello from Linux"); return 0; }\n'
  );
  // result.success, result.exitCode, result.output are actual guest results.
  // result.artifact is a copied Uint8Array of the actual ELF32 i386 program.
} catch (error) {
  // Show the error to the user; do not manufacture success/output.
}
// On user stop: builder.stop(). On React unmount: builder.dispose().
```

`boot(options?: { kernelUrl?: string; initrdUrl?: string; onLog?: (text: string) => void }): Promise<void>` resolves only after the guest emits an exact complete `BLOCKC_READY` serial line. The emulator's own `emulator-ready` event is not Linux readiness. Guest `/init` first mounts proc, sysfs, devtmpfs, devpts, tmpfs, and writable virtio 9p at `/mnt/blockc`, then verifies TCC, headers, startup objects, and its runtime archive. The empty v86 9p filesystem uses the official `host9p` mount tag.

`build(source: string): Promise<{ success: boolean; exitCode: number; output: string; artifact?: Uint8Array }>` accepts one build at a time, only in `ready` state. It writes UTF-8 bytes using `vm.create_file("main.c", bytes)`; the source is never interpolated into shell commands, serial input, URLs, or a network request. Only the command `blockc-build <32-char-random-hex-nonce>` is sent over serial.

The guest deletes any previous artifact, runs `tcc /mnt/blockc/main.c -o /mnt/blockc/program -lm`, and, on compilation success, runs the executable with stdin from `/dev/null`. There is no interactive program-input API. Standard C library headers and libm are supplied. `success` means compilation **and execution** completed with exit status zero. A compilation failure resolves with `success: false` and the genuine nonzero status. A program that returns 7 resolves with status 7 and may still have its compiled artifact. Infrastructure errors, boot/build watchdog expiry, stop, and disposal reject the promise.

The artifact is read with `vm.read_file("program")` and checked for an ELF32 little-endian i386 header. It is not a Windows/macOS binary or WebAssembly. It uses the guest musl dynamic loader and is intended for the image's Linux ABI. To download, make a Blob from a copied byte buffer and revoke its object URL when finished; do not infer success from artifact presence alone.

The `state` getter is `idle | booting | ready | building | error`. `stop()` cancels and rejects in-flight operations, disables callbacks from the old generation, and destroys the VM rather than pausing it. Early initialization is disposed once v86's internals exist. `stop()` resets to `idle`, so a subsequent boot is possible. `dispose()` is terminal. A new instance is also suitable for retry after an error.

`onLog` delivers bounded, batched **plain text** chunks. Render them with React text nodes or `textContent`, never `innerHTML` or terminal command execution. Exceptions from the UI log callback are ignored. Guest compiler/program output is base64-encoded before serial framing, so user output cannot accidentally impersonate markers. Nonces match exact begin, compiled, output, and end lines; a success without a real artifact is rejected.

## Limits and security boundaries

The VM has 256 MiB memory. Source input is capped at 1 MiB UTF-8. Guest compiler timeout is 20 seconds; program timeout is 5 seconds, both using BusyBox with KILL. Wall-clock browser watchdogs are 240 seconds for boot and 120 seconds for build because emulated guest time can be slower. Program stdin is closed. Output is truncated to 65,536 bytes plus a notice; browser lifetime log callbacks are capped at 131,072 characters. Artifact reads accept up to 16 MiB. CPU/file/core/virtual-memory limits constrain guest processes.

No v86 network relay, fetch/wisp backend, modem, or custom 9p server is configured. The kernel has no IP stack or NIC drivers; `CONFIG_NET` exists only for virtio 9p and UNIX sockets. Only browser image downloads use the network. Source and artifacts stay in browser memory and the disposable VM.

This is a disposable development VM, not a multi-tenant security enclave. C code runs as guest root and can modify the guest, fork, crash Linux, or damage its build environment. BusyBox timeout does not guarantee termination of all deliberately detached descendants. Stop and reboot after hostile code, guest crashes, or suspected lingering processes. WASM is still subject to the browser's sandbox, memory pressure, and background-tab throttling.

## Build locally

Use Ubuntu 24.04 with the dependencies listed in `.github/workflows/linux-image.yml`. The build is finite and needs several GiB of disk and substantial CPU time.

```sh
BLOCKC_LINUX_WORK=/tmp/blockc-linux-build \
BLOCKC_LINUX_JOBS=2 bash tools/linux/build.sh /tmp/blockc-linux-image
python3 tools/linux/smoke-test.py /tmp/blockc-linux-image
```

`build.sh` verifies the exact Buildroot tarball SHA-256 and uses its external tree, fixed source epoch, build identity, and `BR2_REPRODUCIBLE=y`. The pinned baseline is Buildroot **2025.02.9**, Linux **6.12.27**, and TinyCC **0.9.27** with musl from the pinned Buildroot release. This is a reproducible recipe, not a claim of independently verified byte-for-byte reproducibility. Buildroot has no native TCC package in this release; `tools/linux/package/blockc-tcc` builds the official Savannah release with the target cross compiler. Its runtime archive is built with cross GCC, avoiding attempts to execute target TCC on the host.

Buildroot removes target headers and static archives by default. `post-build.sh` restores target-only headers, musl development libraries/startup objects, and `libtcc1.a` **after** that cleanup. It checks that the installed compiler itself is an ELF32 i386 executable. Do not remove this hook. `linux.config` keeps serial, initramfs gzip, PCI, virtio legacy PCI, and all 9p drivers built-in, without requiring modules.

The artifact includes expanded configs, guest script sources, SHA256SUMS, QEMU serial/results logs, and Buildroot `legal-info` with license manifests and source archives. Retain and distribute the required corresponding source/licenses when redistributing these GPL/LGPL components. The workflow artifact expires after 30 days; download it for long-term storage. This pinned compiler/kernel baseline should be reviewed and updated before exposing an application publicly.

## Browser acceptance checks after image installation

- Boot in a foreground tab and verify an actual Linux boot log, `tcc -v`, and `BLOCKC_READY` before the UI enables Build.
- Compile/run stdio plus `sin()` from `<math.h>`; check real stdout, exit 0, and downloaded ELF32 bytes.
- Compile invalid C; verify real compiler diagnostics, `success: false`, and no stale artifact.
- Return 7; verify `exitCode: 7`. Run an infinite loop; verify nonzero timeout or browser watchdog failure.
- Print strings that resemble protocol markers; verify they remain output text and do not finish a build.
- Stop during asset loading, boot, and compilation. Verify every pending promise rejects and the old VM cannot become ready later. Dispose on unmount.
- Remove an image or serve HTML in its place; verify the Korean installation instruction. Reject unsafe URL schemes and URL credentials.

No browser tests or Git commits were run for this implementation.

## Official references

- [Buildroot release directory, exact 2025.02.9 archive](https://buildroot.org/downloads/buildroot-2025.02.9.tar.gz) and [Buildroot manual](https://buildroot.org/downloads/manual/manual.html).
- [Kernel.org signed checksum list](https://cdn.kernel.org/pub/linux/kernel/v6.x/sha256sums.asc) and [Linux 6.12.27 archive](https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.12.27.tar.xz).
- [TinyCC official site](https://bellard.org/tcc/), [manual](https://bellard.org/tcc/tcc-doc.html), and [official Savannah releases](https://download.savannah.gnu.org/releases/tinycc/).
- [v86 official serial example](https://github.com/copy/v86/blob/master/examples/serial.html), [filesystem documentation](https://github.com/copy/v86/blob/master/docs/filesystem.md), and [9p kernel configuration](https://github.com/copy/v86/blob/master/docs/linux-9p-image.md). The implementation also follows the installed `v86@0.5.494` typings.
