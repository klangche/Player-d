#!/bin/sh
# Forward a librespot event to the zone app.
PORT="${PLAYERD_HTTP_PORT:-8080}"
# Quotes and backslashes in a track name must not break the JSON.
json() { printf '%s' "$1" | tr '\n' '|' | sed 's/\\/\\\\/g; s/"/\\"/g'; }
artists=$(json "${ARTISTS:-}")
covers=$(json "${COVERS:-}")
payload=$(printf '{"zone":"%s","event":"%s","trackId":"%s","name":"%s","artists":"%s","album":"%s","durationMs":"%s","positionMs":"%s","covers":"%s"}' \
  "$(json "${PLAYERD_ZONE_SLUG:-}")" "${PLAYER_EVENT:-}" "${TRACK_ID:-}" "$(json "${NAME:-}")" "$artists" "$(json "${ALBUM:-}")" "${DURATION_MS:-}" "${POSITION_MS:-}" "$covers")
curl -s -X POST "http://127.0.0.1:${PORT}/api/spotify/event" \
  -H 'Content-Type: application/json' \
  -d "$payload" >/dev/null 2>&1 || true
exit 0
