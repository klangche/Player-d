#!/bin/sh
# Runs inside the freshly installed system, at the end of the Debian installer.
# Everything comes from the ISO, so no network is needed.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
export DEBIAN_FRONTEND=noninteractive

# Only the folder on the ISO, as an apt source of its own.
list="$here/iso.list"
printf 'deb [trusted=yes] file:%s ./\n' "$here/debs" > "$list"
iso_apt() { apt-get -o Dir::Etc::sourcelist="$list" -o Dir::Etc::sourceparts=- -o APT::Get::List-Cleanup=0 "$@"; }
iso_apt update
iso_apt install -y --no-remove --no-install-recommends player-d-zone openssh-server libicu72 avahi-autoipd
mkdir -p /usr/share/dotnet
tar -C /usr/share/dotnet -xzf "$here"/dotnet.tar.gz
ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet
systemctl enable player-d-zone.service
# Network adapters other than the one picked in the installer, USB included.
install -m 755 "$here"/player-d-nic /usr/local/sbin/player-d-nic
install -m 644 "$here"/player-d-nic.rules /etc/udev/rules.d/90-player-d-nic.rules
install -m 644 "$here"/player-d-nic@.service /etc/systemd/system/player-d-nic@.service
rm -rf "$here"
