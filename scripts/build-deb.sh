#!/bin/sh
# Build the Player-d zone Debian package (.deb) with nfpm.
#
#   scripts/build-deb.sh <version> [native-dir]
#
# The zone app and the WebGUI are published from this checkout. The native
# files come from scripts/build-native.sh (default dist/native), named
# <name>-<version>-<arch>[.so]; they are built first, for the same version
# and architecture.
#
# Needs: dotnet 8 SDK, node 22 + npm, nfpm on PATH (or NFPM_BIN).
# Output: dist/deb/player-d-zone_<version>_<arch>.deb (OUT_DIR to change).
set -eu

version="${1:?usage: build-deb.sh <version> [native-dir]}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
native_in="${2:-${NATIVE_DIR:-$repo/dist/native}}"
out="${OUT_DIR:-$repo/dist/deb}"
work="${WORK_DIR:-/tmp/player-d-deb}"
nfpm="${NFPM_BIN:-nfpm}"

log() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

case "${PLATFORM:-$(uname -m)}" in
    x86_64|amd64) deb_arch=amd64; platform=amd64; default_multiarch=x86_64-linux-gnu ;;
    aarch64|arm64) deb_arch=arm64; platform=arm64; default_multiarch=aarch64-linux-gnu ;;
    *) die "unsupported platform ${PLATFORM:-$(uname -m)}" ;;
esac
multiarch="$(dpkg-architecture -qDEB_HOST_MULTIARCH 2>/dev/null || echo "$default_multiarch")"

[ -d "$native_in" ] || die "native dir $native_in not found; run scripts/build-native.sh $version first"

rm -rf "$work"
mkdir -p "$work/app" "$work/native" "$work/etc" "$out"

log "Publishing the zone app"
dotnet restore "$repo/zone/src/PlayerD.Zone/PlayerD.Zone.csproj" --locked-mode
dotnet publish "$repo/zone/src/PlayerD.Zone/PlayerD.Zone.csproj" \
    -c Release --no-restore -o "$work/app"

log "Building the WebGUI"
( cd "$repo/web" && npm ci --silent && npm run build --silent )
rm -rf "$work/app/wwwroot"
cp -R "$repo/web/dist" "$work/app/wwwroot"

log "Collecting the native components ($platform)"
cp "$native_in/libasound_module_pcm_inferno-$version-$platform.so" "$work/native/inferno.so"
cp "$native_in/statime-$version-$platform" "$work/native/statime"
cp "$native_in/librespot-$version-$platform" "$work/native/librespot"
cp "$native_in/shairport-sync-$version-$platform" "$work/native/shairport-sync"
cp "$native_in/nqptp-$version-$platform" "$work/native/nqptp"

log "Writing the default settings"
cp "$repo/zone/alsa-inferno.conf" "$work/etc/asound.conf"
cp "$repo/zone/statime.toml" "$work/etc/statime.toml"
cat > "$work/etc/zone.env" <<'EOF'
PLAYERD_PREFIX="/usr/lib/player-d"
PLAYERD_CONFIG_DIR="/var/lib/player-d"
PLAYERD_HTTP_PORT="8080"
PLAYERD_ZONE_NAME="Zone"
PLAYERD_DANTE_NAME="pd-zone"
PLAYERD_CHANNELS="2"
PLAYERD_SPEAKERS="Main"
PLAYERD_INPUTS="2"
PLAYERD_SAMPLE_RATE="48000"
PLAYERD_DANTE_NIC="eth0"
PLAYERD_AIRPLAY="0"
EOF

log "Packaging with nfpm"
# nfpm reads literal paths: fill the placeholders from packaging/nfpm.yaml.
sed -e "s|\${VERSION}|$version|g" \
    -e "s|\${DEB_ARCH}|$deb_arch|g" \
    -e "s|\${MULTIARCH}|$multiarch|g" \
    -e "s|\${APP_DIR}|$work/app|g" \
    -e "s|\${NATIVE_DIR}|$work/native|g" \
    -e "s|\${ETC_DIR}|$work/etc|g" \
    -e "s|packaging/postinstall.sh|$repo/packaging/postinstall.sh|g" \
    "$repo/packaging/nfpm.yaml" > "$work/nfpm.yaml"
cd "$repo"
"$nfpm" package --packager deb --config "$work/nfpm.yaml" --target "$out"

log "Done. Files in $out:"
ls -1 "$out"
