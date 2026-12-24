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
iso_apt install -y --no-remove --no-install-recommends player-d-zone openssh-server libicu72
mkdir -p /usr/share/dotnet
tar -C /usr/share/dotnet -xzf "$here"/dotnet.tar.gz
ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet
systemctl enable player-d-zone.service
rm -rf "$here"
