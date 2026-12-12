#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
SOURCE="$ROOT/examples/psp"

# The user source is compiled but never executed on the host. The compiler itself
# runs without a network or credentials, with only this PSP folder writable.
docker pull pspdev/pspdev:latest
docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges \
  --pids-limit 256 --memory 2g --cpus 2 \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,source=$SOURCE,target=/source" \
  --workdir /source \
  pspdev/pspdev:latest make -j2

test -s "$SOURCE/EBOOT.PBP"
test -s "$SOURCE/blockc.elf"
printf 'Built examples/psp/EBOOT.PBP and examples/psp/blockc.elf\n'
