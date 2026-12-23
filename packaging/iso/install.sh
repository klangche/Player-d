#!/bin/sh
# Runs inside the freshly installed system, at the end of the Debian installer.
# Everything comes from the ISO, so no network is needed.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
export DEBIAN_FRONTEND=noninteractive

apt-get install -y --no-remove --no-download --no-install-recommends "$here"/debs/*.deb "$here"/player-d-zone.deb
mkdir -p /usr/share/dotnet
tar -C /usr/share/dotnet -xzf "$here"/dotnet.tar.gz
ln -sf /usr/share/dotnet/dotnet /usr/bin/dotnet
systemctl enable player-d-zone.service
rm -rf "$here"
