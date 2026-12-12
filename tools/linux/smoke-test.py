#!/usr/bin/env python3
"""Exercise the real guest image/9p protocol in QEMU, not a browser or a mock."""
import argparse
import base64
import json
import os
from pathlib import Path
import secrets
import selectors
import subprocess
import tempfile
import time


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("image_dir", type=Path)
    args = parser.parse_args()
    image = args.image_dir.resolve()
    with tempfile.TemporaryDirectory(prefix="blockc-smoke-") as root:
        share = Path(root)
        command = [
            "qemu-system-i386", "-machine", "pc", "-cpu", "pentium3",
            "-m", "256", "-smp", "1", "-accel", "tcg", "-display", "none",
            "-monitor", "none", "-serial", "stdio", "-no-reboot", "-nic", "none",
            "-kernel", str(image / "bzImage"), "-initrd", str(image / "rootfs.cpio.gz"),
            "-append", "console=ttyS0,115200 rdinit=/init acpi=off noapic pci=conf1 panic=0",
            "-fsdev", f"local,id=blockc,path={share},security_model=none",
            "-device", "virtio-9p-pci,fsdev=blockc,mount_tag=host9p",
        ]
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, bufsize=0)
        selector = selectors.DefaultSelector()
        selector.register(process.stdout, selectors.EVENT_READ)
        pending = bytearray()
        transcript = bytearray()

        def line(deadline):
            while True:
                if b"\n" in pending:
                    found, _, rest = pending.partition(b"\n")
                    pending[:] = rest
                    return bytes(found).replace(b"\r", b"")
                if time.monotonic() > deadline:
                    raise TimeoutError("guest serial timeout")
                if not selector.select(min(1, max(0, deadline - time.monotonic()))):
                    continue
                data = os.read(process.stdout.fileno(), 4096)
                if not data:
                    raise RuntimeError(f"QEMU exited: {process.poll()}")
                pending.extend(data)
                transcript.extend(data)
                if len(transcript) > 2_000_000:
                    raise RuntimeError("excessive guest serial output")

        results = []
        try:
            deadline = time.monotonic() + 120
            while True:
                boot = line(deadline)
                if boot == b"BLOCKC_READY":
                    break
                if boot.startswith(b"BLOCKC_BOOT_ERROR:"):
                    raise RuntimeError(boot.decode("utf-8", "replace"))
            tests = [
                ("stdio-math", '#include <stdio.h>\n#include <math.h>\nint main(void){volatile double x=0.5; printf("BlockC %.4f\\n",sin(x));return 0;}\n', 0, b"BlockC 0.4794", True),
                ("compile-error", "int main( { broken syntax\n", None, b"", False),
                ("nonzero-exit", "int main(void){return 7;}\n", 7, b"", True),
                ("run-timeout", "int main(void){for(;;){}return 0;}\n", None, b"", True),
            ]
            for name, source, expected, text, artifact_expected in tests:
                (share / "main.c").write_text(source)
                nonce = secrets.token_hex(16).encode()
                process.stdin.write(b"blockc-build " + nonce + b"\n")
                process.stdin.flush()
                output = bytearray()
                started = compiled = False
                deadline = time.monotonic() + 60
                while True:
                    current = line(deadline)
                    if current == b"BLOCKC_BUILD_BEGIN:" + nonce:
                        started = True
                    elif started and current == b"BLOCKC_BUILD_COMPILED:" + nonce:
                        compiled = True
                    elif started and current.startswith(b"BLOCKC_BUILD_OUT:" + nonce + b":"):
                        output.extend(base64.b64decode(current.split(b":", 2)[2], validate=True))
                    elif started and current.startswith(b"BLOCKC_BUILD_END:" + nonce + b":"):
                        status = int(current.rsplit(b":", 1)[1])
                        break
                assert 0 <= status <= 255, (name, status)
                assert (status == expected if expected is not None else status != 0), (name, status, output)
                assert compiled == artifact_expected, (name, "compile marker", output)
                assert text in output, (name, output)
                binary = share / "program"
                if compiled:
                    header = binary.read_bytes()[:20]
                    assert header[:6] == b"\x7fELF\x01\x01" and header[18:20] == b"\x03\x00", (name, header)
                else:
                    assert not binary.exists(), (name, "stale artifact")
                results.append({"case": name, "exitCode": status, "compiled": compiled,
                                "output": output.decode("utf-8", "replace")})
                print(f"Guest smoke test passed: {name} (exit={status})", flush=True)
            (image / "smoke-results.json").write_text(json.dumps(results, indent=2) + "\n")
        finally:
            (image / "smoke-serial.log").write_bytes(transcript)
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            selector.close()


if __name__ == "__main__":
    main()
