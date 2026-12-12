#!/bin/sh
set -eu
target=${1:?Buildroot target directory required}
: "${STAGING_DIR:?Buildroot staging directory required}"

# target-finalize removes usr/include and *.a BEFORE this post-build hook.
# Copy only target development files, never host compiler binaries.
mkdir -p "$target/usr/include" "$target/usr/lib/tcc"
cp -a "$STAGING_DIR/usr/include/." "$target/usr/include/"
cp -a "$STAGING_DIR/usr/lib/tcc/." "$target/usr/lib/tcc/"
# musl crt objects and libc's linker aliases/archives are required by native tcc.
# Buildroot configures musl with --libdir=/lib, while tcc searches /usr/lib.
for directory in "$STAGING_DIR/lib" "$STAGING_DIR/usr/lib"; do
    find "$directory" -maxdepth 1 \( -name '*.o' -o -name '*.a' -o -name '*.so' \) \
        -exec cp -a -t "$target/usr/lib" {} +
done
cp -L "$STAGING_DIR/lib/libc.so" "$target/usr/lib/libc.so"
chmod 755 "$target/init" "$target/usr/bin/blockc-build"
for file in usr/bin/tcc usr/include/stdio.h usr/lib/crt1.o usr/lib/crti.o usr/lib/crtn.o usr/lib/libc.so usr/lib/libc.a usr/lib/tcc/libtcc1.a; do
    test -s "$target/$file" || { echo "Missing compiler input: $file" >&2; exit 1; }
done
# Verify target tcc is i386 ELF, not an accidentally installed host executable.
python3 - "$target/usr/bin/tcc" <<'PY'
import struct, sys
with open(sys.argv[1], 'rb') as f:
    h = f.read(20)
assert h[:6] == b'\x7fELF\x01\x01', 'tcc must be little-endian ELF32'
assert struct.unpack_from('<H', h, 18)[0] == 3, 'tcc must target i386'
PY
