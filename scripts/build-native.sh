#!/bin/sh
# Build the native audio components for a release. CI runs this on amd64 and
# arm64 runners and attaches the files to the GitHub release; it also works on
# a local machine. The components are built for the machine that runs the
# script, so $PLATFORM (or `uname -m`) picks the file name suffix.
#
#   scripts/build-native.sh 0.3.0
#   PLATFORM=arm64 scripts/build-native.sh 0.3.0
#
# Output: $OUT_DIR (default dist/native), named
# <name>-<version>-<amd64|arm64>[.so]. The refs come from
# scripts/native-refs.sh, the same file the installer uses.
#
# Needs: git, a C and a Rust toolchain, autotools, pkg-config, and the dev
# packages the workflow installs (alsa, ssl, avahi, soxr, popt, config, plist,
# sodium, gcrypt, uuid, ffmpeg).
set -eu

version="${1:?usage: build-native.sh <version>}"
out="${OUT_DIR:-dist/native}"
work="${WORK_DIR:-/tmp/player-d-native}"

case "${PLATFORM:-$(uname -m)}" in
    x86_64|amd64) platform=amd64 ;;
    aarch64|arm64) platform=arm64 ;;
    *) echo "error: unsupported platform ${PLATFORM:-$(uname -m)}" >&2; exit 1 ;;
esac

. "$(cd "$(dirname "$0")" && pwd)/native-refs.sh"

log() { printf '%s\n' "$*"; }

clone_ref() {
    url="$1"
    dir="$2"
    ref="$3"
    if [ ! -d "$dir/.git" ]; then
        log "Cloning $url"
        git clone "$url" "$dir"
    fi
    git -C "$dir" fetch --tags --force origin
    git -C "$dir" checkout --force "$ref"
    git -C "$dir" submodule update --init --recursive
}

rm -rf "$out"
mkdir -p "$out" "$work"

log "Building Inferno ($INFERNO_REF)"
clone_ref https://github.com/teodly/inferno "$work/inferno" "$INFERNO_REF"
( cd "$work/inferno" && cargo build --release -p alsa_pcm_inferno )
install -m 0644 "$work/inferno/target/release/libasound_module_pcm_inferno.so" \
    "$out/libasound_module_pcm_inferno-$version-$platform.so"

log "Building Statime ($STATIME_REF)"
clone_ref https://github.com/teodly/statime "$work/statime" "$STATIME_REF"
( cd "$work/statime" && cargo build --release -p statime-linux --bin statime )
install -m 0755 "$work/statime/target/release/statime" \
    "$out/statime-$version-$platform"

log "Building librespot ($LIBRESPOT_REF)"
clone_ref https://github.com/librespot-org/librespot "$work/librespot" "$LIBRESPOT_REF"
( cd "$work/librespot" && cargo build --release -p librespot )
install -m 0755 "$work/librespot/target/release/librespot" \
    "$out/librespot-$version-$platform"

log "Building shairport-sync ($SHAIRPORT_REF)"
clone_ref https://github.com/mikebrady/shairport-sync "$work/shairport-sync" "$SHAIRPORT_REF"
( cd "$work/shairport-sync" \
    && autoreconf -fi \
    && ./configure --with-airplay-2 --with-pipe --with-stdout --with-avahi \
        --with-ssl=openssl --with-soxr --sysconfdir=/etc \
    && make -j"$(nproc)" )
install -m 0755 "$work/shairport-sync/shairport-sync" \
    "$out/shairport-sync-$version-$platform"

log "Building nqptp ($NQPTP_REF)"
clone_ref https://github.com/mikebrady/nqptp "$work/nqptp" "$NQPTP_REF"
( cd "$work/nqptp" \
    && autoreconf -fi \
    && ./configure \
    && make -j"$(nproc)" )
install -m 0755 "$work/nqptp/nqptp" "$out/nqptp-$version-$platform"

log "Done. Files in $out:"
ls -1 "$out"
