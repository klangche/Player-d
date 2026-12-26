#!/bin/sh
# Build the Player-d installer ISO (amd64): the Debian 12 netinst installer
# plus the zone package, its libraries and the .NET runtime. The same ISO
# boots a VM and a physical PC (BIOS and UEFI).
#
#   scripts/build-iso.sh <version> <deb-file>
#
# Needs: xorriso, curl, docker, dpkg-deb, tar, gzip.
# Output: dist/iso/player-d-<version>-amd64.iso (OUT_DIR to change).
set -eu

version="${1:?usage: build-iso.sh <version> <deb-file>}"
deb="${2:?usage: build-iso.sh <version> <deb-file>}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
out="${OUT_DIR:-$repo/dist/iso}"
work="${WORK_DIR:-/tmp/player-d-iso}"
base_url="${DEBIAN_CD_URL:-https://cdimage.debian.org/cdimage/archive/latest-oldstable/amd64/iso-cd}"

log() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

for tool in xorriso curl docker dpkg-deb tar gzip sha256sum bash; do
    command -v "$tool" >/dev/null 2>&1 || die "$tool not found"
done
[ -f "$deb" ] || die "package $deb not found"

rm -rf "$work"
mkdir -p "$work/payload/debs" "$out"

log "Downloading the Debian 12 netinst ISO"
curl -fsSL "$base_url/SHA256SUMS" -o "$work/SHA256SUMS"
base_name="$(awk '$2 ~ /^debian-12\.[0-9.]+-amd64-netinst\.iso$/ { print $2; exit }' "$work/SHA256SUMS")"
[ -n "$base_name" ] || die "no Debian 12 netinst ISO at $base_url"
curl -fsSL "$base_url/$base_name" -o "$work/$base_name"
(cd "$work" && grep " $base_name\$" SHA256SUMS | sha256sum -c -)

log "Downloading the .NET 8 runtime"
curl -fsSL https://dot.net/v1/dotnet-install.sh -o "$work/dotnet-install.sh"
for runtime in dotnet aspnetcore; do
    bash "$work/dotnet-install.sh" --channel 8.0 --runtime "$runtime" --install-dir "$work/dotnet" --no-path
done
tar -C "$work/dotnet" -czf "$work/payload/dotnet.tar.gz" .

# The runtime ships as files, so the package must not ask apt for it.
log "Preparing the zone package"
dpkg-deb -R "$deb" "$work/deb"
sed -i 's/aspnetcore-runtime-8\.0, *//; s/, *aspnetcore-runtime-8\.0//' "$work/deb/DEBIAN/control"
dpkg-deb -b "$work/deb" "$work/payload/player-d-zone.deb" >/dev/null

# A plain Debian container has less installed than the target, so this pool
# holds every library the target can miss. It fails if a binary still cannot
# find a library.
log "Collecting the libraries the package needs"
docker run --rm -v "$work/payload:/payload" debian:bookworm sh -euc '
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends --download-only /payload/player-d-zone.deb libicu72 openssh-server avahi-autoipd
    cp /var/cache/apt/archives/*.deb /payload/debs/
    # The installed system already has this one, tied to the exact version of
    # dbus. Without the new one here, apt removes it and then stops.
    (cd /payload/debs && apt-get download -qq dbus-user-session)
    # A package list, so the installer can use the folder as an apt source.
    # apt stops with an internal error on package files named one by one.
    cp /payload/player-d-zone.deb /payload/debs/
    apt-get install -y -qq --no-install-recommends apt-utils >/dev/null
    (cd /payload/debs && apt-ftparchive packages . > Packages)
    DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends /payload/player-d-zone.deb >/dev/null
    for file in /usr/bin/statime /usr/bin/librespot /usr/bin/shairport-sync /usr/bin/nqptp \
        /usr/lib/x86_64-linux-gnu/alsa-lib/libasound_module_pcm_inferno.so; do
        if ldd "$file" | grep "not found"; then echo "missing libraries: $file" >&2; exit 1; fi
    done
'
cp "$repo/packaging/iso/install.sh" "$repo/packaging/iso/player-d-nic" \
    "$repo/packaging/iso/player-d-nic.rules" "$repo/packaging/iso/player-d-nic@.service" "$work/payload/"

log "Writing the ISO"
final="$out/player-d-${version}-amd64.iso"
boot="preseed/file=/cdrom/preseed.cfg"
# BIOS boot (isolinux): one entry, starts by itself after 10 seconds.
cat > "$work/isolinux.cfg" <<EOF
default playerd
prompt 1
timeout 100
label playerd
  kernel /install.amd/vmlinuz
  append vga=788 initrd=/install.amd/initrd.gz $boot ---
EOF
# UEFI boot (grub).
cat > "$work/grub.cfg" <<EOF
set timeout=10
menuentry "Install Player-d" {
    linux /install.amd/vmlinuz vga=788 $boot ---
    initrd /install.amd/initrd.gz
}
EOF
xorriso -indev "$work/$base_name" -outdev "$final" \
    -map "$work/payload" /player-d \
    -map "$repo/packaging/iso/preseed.cfg" /preseed.cfg \
    -map "$work/isolinux.cfg" /isolinux/isolinux.cfg \
    -map "$work/grub.cfg" /boot/grub/grub.cfg \
    -boot_image any replay

log "Done: $final"
