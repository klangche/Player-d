#!/bin/sh
# Forward a librespot event to the zone app.
PORT="${PLAYERD_HTTP_PORT:-8080}"
artists=$(printf '%s' "${ARTISTS:-}" | tr '\n' '|')
covers=$(printf '%s' "${COVERS:-}" | tr '\n' '|')
payload=$(printf '{"event":"%s","trackId":"%s","name":"%s","artists":"%s","album":"%s","durationMs":"%s","positionMs":"%s","covers":"%s"}' \
  "${PLAYER_EVENT:-}" "${TRACK_ID:-}" "${NAME:-}" "$artists" "${ALBUM:-}" "${DURATION_MS:-}" "${POSITION_MS:-}" "$covers")
curl -s -X POST "http://127.0.0.1:${PORT}/api/spotify/event" \
  -H 'Content-Type: application/json' \
  -d "$payload" >/dev/null 2>&1 || true
exit 0
