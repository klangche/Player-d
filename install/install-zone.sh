#!/bin/sh
# Player-d zone installer for a Debian/Ubuntu VM or LXC container.
# One zone per VM or container. Run as root.
#
#   sudo sh install/install-zone.sh
#
# Settings (environment variables, all optional):
#   PLAYERD_PREFIX=/opt/player-d      where the app is installed
#   PLAYERD_CONFIG_DIR=/var/lib/player-d  zone settings and state
#                                     (/config is kept for older installs)
#   PLAYERD_HTTP_PORT=8080            web page port
#   PLAYERD_ZONE_NAME=Zone
#   PLAYERD_DANTE_NAME=pd-zone
#   PLAYERD_CHANNELS=2
#   PLAYERD_SPEAKERS=Main
#   PLAYERD_INPUTS=2
#   PLAYERD_SAMPLE_RATE=48000
#   PLAYERD_DANTE_NIC=eth0            interface on the Dante network
#   PLAYERD_COMPONENTS=all            all: app + Dante + receivers
#                                     app: app only (demo, no Dante audio)
#   PLAYERD_NO_SYSTEMD=0              set 1 to skip the systemd unit
#
# The install builds from this checkout, so run it from the repository
# root after `git clone`. It needs network access to fetch packages and
# the pinned component sources.
set -eu

PLAYERD_PREFIX="${PLAYERD_PREFIX:-/opt/player-d}"
# State folder: /var/lib/player-d, or /config when an older install has it.
if [ -z "${PLAYERD_CONFIG_DIR:-}" ]; then
    if [ -d /config ]; then PLAYERD_CONFIG_DIR=/config; else PLAYERD_CONFIG_DIR=/var/lib/player-d; fi
fi
PLAYERD_HTTP_PORT="${PLAYERD_HTTP_PORT:-8080}"
PLAYERD_ZONE_NAME="${PLAYERD_ZONE_NAME:-Zone}"
PLAYERD_DANTE_NAME="${PLAYERD_DANTE_NAME:-pd-zone}"
PLAYERD_CHANNELS="${PLAYERD_CHANNELS:-2}"
PLAYERD_SPEAKERS="${PLAYERD_SPEAKERS:-Main}"
PLAYERD_INPUTS="${PLAYERD_INPUTS:-2}"
PLAYERD_SAMPLE_RATE="${PLAYERD_SAMPLE_RATE:-48000}"
PLAYERD_DANTE_NIC="${PLAYERD_DANTE_NIC:-eth0}"
PLAYERD_COMPONENTS="${PLAYERD_COMPONENTS:-all}"
PLAYERD_NO_SYSTEMD="${PLAYERD_NO_SYSTEMD:-0}"


log() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run as root"
[ -f /etc/debian_version ] || die "Debian or Ubuntu is required"
case "$PLAYERD_COMPONENTS" in
    all|app) ;;
    *) die "PLAYERD_COMPONENTS must be all or app" ;;
esac

src_root="$(cd "$(dirname "$0")/.." && pwd)"

# Pinned sources for the native components, shared with CI.
. "$src_root/scripts/native-refs.sh"
work=/tmp/player-d-build
app_dir="$PLAYERD_PREFIX/app"
multiarch="$(dpkg-architecture -qDEB_HOST_MULTIARCH 2>/dev/null || echo "$(uname -m)-linux-gnu")"
alsa_dir="/usr/lib/$multiarch/alsa-lib"

export DEBIAN_FRONTEND=noninteractive
log "Installing system packages"
apt-get update
apt-get install -y --no-install-recommends \
    ca-certificates curl git build-essential autoconf automake libtool pkg-config \
    libasound2-dev libavahi-client-dev libssl-dev libsoxr-dev libpopt-dev \
    libconfig-dev libplist-dev libsodium-dev libgcrypt-dev uuid-dev \
    libavutil-dev libavcodec-dev libavformat-dev libswresample-dev \
    avahi-daemon xxd

# ---- toolchains ----

if ! command -v dotnet >/dev/null 2>&1; then
    log "Installing the .NET 8 SDK"
    curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh
    bash /tmp/dotnet-install.sh --channel 8.0 --install-dir /usr/local/dotnet
    ln -sf /usr/local/dotnet/dotnet /usr/local/bin/dotnet
fi

node_major=0
if command -v node >/dev/null 2>&1; then
    node_major="$(node -p 'process.versions.node.split(".")[0]')"
fi
if [ "$node_major" -lt 20 ]; then
    log "Installing Node.js 22"
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y --no-install-recommends nodejs
fi

if [ "$PLAYERD_COMPONENTS" = "all" ]; then
    if ! command -v cargo >/dev/null 2>&1; then
        log "Installing Rust"
        curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
            | sh -s -- -y --profile minimal
    fi
    # shellcheck disable=SC1091
    [ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
fi

# ---- the zone app and the WebGUI ----

log "Building the zone app"
rm -rf "$app_dir"
mkdir -p "$app_dir"
dotnet restore "$src_root/zone/src/PlayerD.Zone/PlayerD.Zone.csproj" --locked-mode
dotnet publish "$src_root/zone/src/PlayerD.Zone/PlayerD.Zone.csproj" \
    -c Release --no-restore -o "$app_dir"

log "Building the WebGUI"
( cd "$src_root/web" && npm ci && npm run build )
rm -rf "$app_dir/wwwroot"
cp -R "$src_root/web/dist" "$app_dir/wwwroot"

# ---- native audio components ----

clone_ref() {
    url="$1"
    dir="$2"
    ref="$3"
    if [ ! -d "$dir/.git" ]; then
        git clone "$url" "$dir"
    fi
    git -C "$dir" fetch --tags --force origin
    git -C "$dir" checkout --force "$ref"
}

build_inferno() {
    log "Building Inferno"
    clone_ref https://github.com/teodly/inferno "$work/inferno" "$INFERNO_REF"
    git -C "$work/inferno" submodule update --init --recursive
    ( cd "$work/inferno" && cargo build --release -p alsa_pcm_inferno )
    mkdir -p "$alsa_dir"
    install -m 0644 \
        "$work/inferno/target/release/libasound_module_pcm_inferno.so" \
        "$alsa_dir/"
}

build_statime() {
    log "Building Statime"
    clone_ref https://github.com/teodly/statime "$work/statime" "$STATIME_REF"
    git -C "$work/statime" submodule update --init --recursive
    ( cd "$work/statime" && cargo build --release -p statime-linux --bin statime )
    install -m 0755 "$work/statime/target/release/statime" /usr/local/bin/statime
}

build_receivers() {
    log "Building librespot"
    clone_ref https://github.com/librespot-org/librespot "$work/librespot" "$LIBRESPOT_REF"
    ( cd "$work/librespot" && cargo build --release -p librespot )
    install -m 0755 "$work/librespot/target/release/librespot" /usr/local/bin/librespot

    log "Building shairport-sync"
    clone_ref https://github.com/mikebrady/shairport-sync "$work/shairport-sync" "$SHAIRPORT_REF"
    ( cd "$work/shairport-sync" \
        && autoreconf -fi \
        && ./configure --with-airplay-2 --with-pipe --with-stdout --with-avahi \
            --with-ssl=openssl --with-soxr --sysconfdir=/etc \
        && make -j"$(nproc)" \
        && make install )

    log "Building nqptp"
    clone_ref https://github.com/mikebrady/nqptp "$work/nqptp" "$NQPTP_REF"
    ( cd "$work/nqptp" \
        && autoreconf -fi \
        && ./configure \
        && make -j"$(nproc)" \
        && make install )
}

if [ "$PLAYERD_COMPONENTS" = "all" ]; then
    mkdir -p "$work"
    build_inferno
    build_statime
    build_receivers
else
    log "Skipping Dante and receiver components (PLAYERD_COMPONENTS=app)"
fi

# ---- configuration ----

log "Writing configuration"
mkdir -p /etc/player-d "$PLAYERD_CONFIG_DIR"
cp "$src_root/zone/alsa-inferno.conf" /etc/asound.conf
sed "s/interface = \"eth0\"/interface = \"$PLAYERD_DANTE_NIC\"/" \
    "$src_root/zone/statime.toml" > /etc/player-d/statime.toml
install -m 0755 "$src_root/zone/spotify-event.sh" /usr/local/bin/spotify-event.sh
install -m 0755 "$src_root/install/player-d-zone-start" /usr/local/bin/player-d-zone-start

cat > /etc/player-d/zone.env <<EOF
PLAYERD_PREFIX="$PLAYERD_PREFIX"
PLAYERD_CONFIG_DIR="$PLAYERD_CONFIG_DIR"
PLAYERD_HTTP_PORT="$PLAYERD_HTTP_PORT"
PLAYERD_ZONE_NAME="$PLAYERD_ZONE_NAME"
PLAYERD_DANTE_NAME="$PLAYERD_DANTE_NAME"
PLAYERD_CHANNELS="$PLAYERD_CHANNELS"
PLAYERD_SPEAKERS="$PLAYERD_SPEAKERS"
PLAYERD_INPUTS="$PLAYERD_INPUTS"
PLAYERD_SAMPLE_RATE="$PLAYERD_SAMPLE_RATE"
PLAYERD_DANTE_NIC="$PLAYERD_DANTE_NIC"
PLAYERD_AIRPLAY="${PLAYERD_AIRPLAY:-0}"
EOF

# ---- service ----

if [ "$PLAYERD_NO_SYSTEMD" = "1" ] || ! command -v systemctl >/dev/null 2>&1; then
    log "systemd not installed. Start the zone by hand:"
    log "  /usr/local/bin/player-d-zone-start"
else
    install -m 0644 "$src_root/install/player-d-zone.service" \
        /etc/systemd/system/player-d-zone.service
    systemctl daemon-reload
    systemctl enable --now player-d-zone.service
    log "Started player-d-zone.service"
fi

log "Done. Open http://<host>:$PLAYERD_HTTP_PORT"
log "API check: curl -s http://127.0.0.1:$PLAYERD_HTTP_PORT/api/health"
