#!/bin/sh
set -eu

: "${ZONE_NAME:?ZONE_NAME must be set}"
: "${RX_CHANNELS:=8}"
: "${SAMPLE_RATE:=48000}"
: "${RX_LATENCY_NS:=10000000}"
: "${RECORD_DIR:=/record}"

export INFERNO_NAME="$ZONE_NAME"
export INFERNO_BIND_IP="${INFERNO_BIND_IP:-eth0}"
export INFERNO_RX_CHANNELS="$RX_CHANNELS"
export INFERNO_TX_CHANNELS=0
export INFERNO_SAMPLE_RATE="$SAMPLE_RATE"
export INFERNO_RX_LATENCY_NS="$RX_LATENCY_NS"

mkdir -p "$RECORD_DIR"

# PTPv1 slave; exports the media clock on /tmp/ptp-usrvclock (Inferno's default).
statime -c /etc/statime/statime.toml &

# Give the clock socket a moment, but start Inferno even if PTP is late.
i=0
while [ ! -S /tmp/ptp-usrvclock ] && [ "$i" -lt 50 ]; do
	i=$((i + 1))
	sleep 0.1
done

# arecord keeps the ALSA PCM open, so the Dante device stays advertised and
# received audio is written to disk. Raw s32le: no header to finalise on stop.
exec arecord -D inferno -f S32_LE -c "$RX_CHANNELS" -r "$SAMPLE_RATE" -t raw \
	"$RECORD_DIR/$ZONE_NAME.raw"
