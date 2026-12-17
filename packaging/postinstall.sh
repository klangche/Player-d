#!/bin/sh
# Package postinstall: create the service user and enable the zone service
# when systemd is running (it is not in a plain LXC container without it).
set -eu

if ! id -u player-d >/dev/null 2>&1; then
    useradd --system --no-create-home --home-dir /var/lib/player-d --shell /usr/sbin/nologin player-d
fi

if [ -d /run/systemd/system ]; then
    systemctl daemon-reload
    systemctl enable player-d-zone.service
    systemctl restart player-d-zone.service || true
fi
