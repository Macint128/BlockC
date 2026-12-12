#!/usr/bin/env python3
"""Decode an optional workflow input to one fixed PSP source path, never a shell."""
import base64
import binascii
import os
from pathlib import Path

MAX_SOURCE_BYTES = 48 * 1024
MAX_ENCODED_CHARS = 4 * ((MAX_SOURCE_BYTES + 2) // 3)
ROOT = Path(__file__).resolve().parents[2]
DESTINATION = ROOT / "examples" / "psp" / "main.c"


def decode_source(encoded: str) -> bytes:
    if len(encoded) > MAX_ENCODED_CHARS:
        raise ValueError("source_b64 exceeds 65536 characters / 48 KiB decoded")
    try:
        source = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as error:
        raise ValueError("source_b64 must be strict standard base64 without whitespace") from error
    if not source or len(source) > MAX_SOURCE_BYTES:
        raise ValueError("C source must contain 1..49152 bytes")
    if b"\x00" in source:
        raise ValueError("C source cannot contain NUL bytes")
    try:
        source.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("C source must be UTF-8 text") from error
    return source


def main() -> None:
    encoded = os.environ.get("SOURCE_B64", "")
    if not encoded:
        print("Using checked-in examples/psp/main.c")
        return
    try:
        source = decode_source(encoded)
    except ValueError as error:
        raise SystemExit(f"Invalid source_b64: {error}") from error
    if DESTINATION.is_symlink():
        raise SystemExit("Refusing a symbolic-link source destination")
    DESTINATION.write_bytes(source)
    print(f"Prepared examples/psp/main.c ({len(source)} bytes)")


if __name__ == "__main__":
    main()
