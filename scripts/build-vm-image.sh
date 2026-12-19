#!/bin/sh
# Build the Player-d zone VM image (qcow2) on the Debian 12 cloud image.
#
#   sudo scripts/build-vm-image.sh <version> [deb-file]
#
# Starts from the Debian 12 genericcloud image, installs the .NET 8 ASP.NET
# Core runtime, the zone .deb and enables the zone service. cloud-init stays
# in place, so a clone gets its user, SSH key, host name and network from the
# VM host (Proxmox cloud-init). Each clone starts with fresh cloud-init state,
# SSH host keys and machine-id.
#
# The image is changed without guest network access: the host downloads the
# runtime and the packages, then virt-customize copies them in. libguestfs
# guest networking is not reliable on every host.
#
# Needs: root, qemu-utils, libguestfs-tools, dpkg-deb, tar and gzip on the
# build host, network on the host.
# Output: dist/vm/player-d-zone-<version>-<arch>.qcow2 (OUT_DIR to change).
set -eu

version="${1:?usage: build-vm-image.sh <version> [deb-file]}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
deb="${2:-}"
out="${OUT_DIR:-$repo/dist/vm}"
work="${WORK_DIR:-/tmp/player-d-vm}"
size="${VM_IMAGE_SIZE:-8G}"
base_url="${DEBIAN_CLOUD_URL:-https://cloud.debian.org/images/cloud/bookworm/latest}"

log() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || die "run as root (libguestfs needs it)"
for tool in qemu-img virt-customize curl sha512sum awk dpkg-deb tar gzip bash; do
    command -v "$tool" >/dev/null 2>&1 || die "$tool not found; install qemu-utils, libguestfs-tools, dpkg-dev and tar"
done

case "$(uname -m)" in
    x86_64|amd64) arch=amd64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) die "unsupported machine $(uname -m)" ;;
esac

if [ -z "$deb" ]; then
    deb="$repo/dist/deb/player-d-zone_${version}_${arch}.deb"
    # nfpm writes a Debian version: 0.3.0-beta.77 becomes 0.3.0~beta.77.
    [ -f "$deb" ] || deb="$repo/dist/deb/player-d-zone_$(printf '%s' "$version" | tr '-' '~')_${arch}.deb"
fi
[ -f "$deb" ] || die "package $deb not found; run scripts/build-deb.sh $version first"

rm -rf "$work"
mkdir -p "$work" "$out"

base_name="debian-12-genericcloud-$arch.qcow2"
image="$work/player-d-zone-$arch.qcow2"
log "Downloading the Debian 12 cloud image ($arch)"
curl -fsSL "$base_url/$base_name" -o "$image"
curl -fsSL "$base_url/SHA512SUMS" -o "$work/SHA512SUMS"
sum="$(awk -v f="$base_name" '$2 == f { print $1 }' "$work/SHA512SUMS")"
[ -n "$sum" ] || die "$base_name missing from SHA512SUMS"
printf '%s  %s\n' "$sum" "$image" | sha512sum -c -

log "Growing the disk to $size"
qemu-img resize "$image" "$size" >/dev/null

log "Downloading the .NET 8 runtime"
curl -fsSL https://dot.net/v1/dotnet-install.sh -o "$work/dotnet-install.sh"
bash "$work/dotnet-install.sh" --channel 8.0 --runtime dotnet --install-dir "$work/dotnet" --no-path
bash "$work/dotnet-install.sh" --channel 8.0 --runtime aspnetcore --install-dir "$work/dotnet" --no-path
tar -C "$work/dotnet" -czf "$work/dotnet.tar.gz" .

# The runtime is in /usr/share/dotnet, so the package does not need the
# aspnetcore-runtime-8.0 apt package on the image.
log "Preparing player-d-zone_${version}_${arch}.deb"
dpkg-deb -R "$deb" "$work/deb"
sed -i '/^Depends: aspnetcore-runtime-8\.0$/d' "$work/deb/DEBIAN/control"
dpkg-deb -b "$work/deb" "$work/player-d-zone.deb" >/dev/null

log "Installing the .NET runtime and player-d-zone_${version}_${arch}.deb"
# The postinstall cannot enable the service here (no systemd in the build
# chroot), so the want link is created directly. cloud-init and the SSH host
# keys are reset so every clone starts clean.
virt-customize -a "$image" \
    --upload "$work/player-d-zone.deb:/tmp/player-d-zone.deb" \
    --upload "$work/dotnet.tar.gz:/tmp/dotnet.tar.gz" \
    --run-command 'mkdir -p /usr/share/dotnet && tar -C /usr/share/dotnet -xzf /tmp/dotnet.tar.gz && rm -f /tmp/dotnet.tar.gz && ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet' \
    --run-command 'cd /tmp && dpkg -i ./player-d-zone.deb && rm -f /tmp/player-d-zone.deb' \
    --run-command 'ln -sf /lib/systemd/system/player-d-zone.service /etc/systemd/system/multi-user.target.wants/player-d-zone.service' \
    --run-command 'cloud-init clean --logs; truncate -s 0 /etc/machine-id; rm -f /etc/ssh/ssh_host_*'

log "Compressing the image"
final="$out/player-d-zone-${version}-${arch}.qcow2"
qemu-img convert -c -O qcow2 "$image" "$final"

log "Done. Files in $out:"
ls -1 "$out"
