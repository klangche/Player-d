#!/bin/sh
# Zone entrypoint: start the PTPv1 clock, then the zone app. The app
# opens the Inferno device and keeps it open, so the zone stays one
# Dante device with inputs and speaker outputs.
set -eu

export INFERNO_NAME="${PLAYERD_DANTE_NAME:-pd-zone}"
export INFERNO_BIND_IP="${PLAYERD_DANTE_NIC:-eth0}"
export INFERNO_RX_CHANNELS="${PLAYERD_INPUTS:-2}"
export INFERNO_TX_CHANNELS="${PLAYERD_CHANNELS:-2}"
export INFERNO_SAMPLE_RATE="${PLAYERD_SAMPLE_RATE:-48000}"
export INFERNO_RX_LATENCY_NS="${PLAYERD_RX_LATENCY_NS:-10000000}"

# Spotify Connect: a named pipe librespot writes raw PCM to.
mkdir -p /tmp
if [ ! -p /tmp/spotify.fifo ]; then
    mkfifo /tmp/spotify.fifo 2>/dev/null || true
fi

# AirPlay: a named pipe shairport-sync writes raw PCM to.
if [ ! -p /tmp/airplay.fifo ]; then
    mkfifo /tmp/airplay.fifo 2>/dev/null || true
fi

# nqptp: timing helper required by AirPlay 2. Start it in the background.
if command -v nqptp >/dev/null 2>&1; then
    nqptp &
fi

# PTPv1 slave; exports the media clock on /tmp/ptp-usrvclock (Inferno's
# default). Start the app even if PTP is late.
statime -c /etc/statime/statime.toml &
i=0
while [ ! -S /tmp/ptp-usrvclock ] && [ "$i" -lt 50 ]; do
	i=$((i + 1))
	sleep 0.1
done

exec dotnet /app/PlayerD.Zone.dll
