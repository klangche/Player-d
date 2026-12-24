#!/bin/sh
# Checks which saved files `player-d-zone setup` replaces.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
seed='{"Zones":[{"Slug":"zone","Building":"","Zone":"Zone"}],"Plans":[]}'

# run <places json> <dante json> -> the files left after setup
run() {
    rm -rf "$tmp/state"
    mkdir "$tmp/state"
    printf '%s' "$1" > "$tmp/state/places.json"
    printf '%s' "$2" > "$tmp/state/dante.json"
    echo '{}' > "$tmp/state/zone.json"
    echo ens9 > "$tmp/state/dante-nic"
    printf 'Kitchen\npd-k\nens1\n\n\n\n' \
        | PLAYERD_ENV_FILE="$tmp/zone.env" PLAYERD_CONFIG_DIR="$tmp/state" sh "$root/install/player-d-zone" setup >/dev/null
    ls "$tmp/state" | tr '\n' ' '
}

check() {
    [ "$2" = "$3" ] || { echo "FAIL $1: left '$2', expected '$3'"; exit 1; }
    echo "pass $1"
}

check "fresh machine takes the answers" \
    "$(run "$seed" '{"Devices":[],"Patch":[]}')" "dante.json "
check "mapped speakers keep the zone" \
    "$(run "$seed" '{"Devices":[],"Patch":[{"Id":"a"}]}')" "dante.json places.json zone.json "
check "a placed zone is kept" \
    "$(run '{"Zones":[{"Slug":"zone","Building":"House"}]}' '{"Patch":[]}')" "dante.json places.json zone.json "
check "two zones are kept" \
    "$(run '{"Zones":[{"Slug":"a","Building":""},{"Slug":"b","Building":""}]}' '{"Patch":[]}')" "dante.json places.json zone.json "
