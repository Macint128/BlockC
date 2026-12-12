#!/usr/bin/env bash
set -euo pipefail
recipe=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=${BLOCKC_LINUX_WORK:-/tmp/blockc-linux-build}
output=${1:-"$recipe/out"}
mkdir -p "$work/downloads" "$output"
output=$(cd "$output" && pwd)
version=2025.02.9
archive="$work/buildroot-$version.tar.gz"
if [[ ! -f "$archive" ]]; then
  curl --fail --location --retry 3 "https://buildroot.org/downloads/buildroot-$version.tar.gz" -o "$archive"
fi
printf '%s  %s\n' fb98940b47cfbca86ffa18693892ad5b9cf0a2493223b77539fc6b2155438a67 "$archive" | sha256sum --check -
if [[ ! -d "$work/buildroot-$version" ]]; then tar -xzf "$archive" -C "$work"; fi
mkdir -p "$work/downloads/linux"
kernel="$work/downloads/linux/linux-6.12.27.tar.xz"
if [[ ! -f "$kernel" ]]; then
  curl --fail --location --retry 3 https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.12.27.tar.xz -o "$kernel"
fi
printf '%s  %s\n' 8f4655a4cc7f93d72f515bbca54756de26ddaf5949790da6a17f766e3c33dc79 "$kernel" | sha256sum --check -
export SOURCE_DATE_EPOCH=1747267200
export TZ=UTC LANG=C LC_ALL=C
export KBUILD_BUILD_USER=blockc KBUILD_BUILD_HOST=builder KBUILD_BUILD_VERSION=1
export KBUILD_BUILD_TIMESTAMP='Thu May 15 00:00:00 UTC 2025'
chmod +x "$recipe/post-build.sh" "$recipe/overlay/init" "$recipe/overlay/usr/bin/blockc-build"
make -C "$work/buildroot-$version" O="$work/output" BR2_EXTERNAL="$recipe" \
  BR2_DL_DIR="$work/downloads" blockc_v86_defconfig
make -C "$work/buildroot-$version" O="$work/output" BR2_EXTERNAL="$recipe" \
  BR2_DL_DIR="$work/downloads" -j"${BLOCKC_LINUX_JOBS:-$(nproc)}"
install -m 644 "$work/output/images/bzImage" "$output/bzImage"
install -m 644 "$work/output/images/rootfs.cpio.gz" "$output/rootfs.cpio.gz"
install -m 644 "$work/output/.config" "$output/buildroot.config"
install -m 644 "$work/output/build/linux-6.12.27/.config" "$output/linux.config"
install -m 644 "$recipe/overlay/init" "$output/init.source"
install -m 644 "$recipe/overlay/usr/bin/blockc-build" "$output/blockc-build.source"
# Preserve the exact downloaded source archives for license/source compliance.
make -C "$work/buildroot-$version" O="$work/output" BR2_EXTERNAL="$recipe" \
  BR2_DL_DIR="$work/downloads" legal-info
cp -a "$work/output/legal-info" "$output/legal-info"
(cd "$output" && sha256sum bzImage rootfs.cpio.gz > SHA256SUMS)
printf '%s\n' 'Images built. Runtime status is determined by the smoke-test and browser test, not this message.'
