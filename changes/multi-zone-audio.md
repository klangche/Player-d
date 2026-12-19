Type: Added

Summary: One app and one Inferno device now run all zones in audio, not
only in the GUI. A new site layout allocates TX speaker channels to the
zones from `places.json` in place order (start at channel 0, total cap
256); patch rows match zones by slug or name and are used once. Each
zone has its own master, mute, source levels and speaker levels from
`levels.json`, and each matrix route is capped by the master level and
mute of the zone that owns its output. The primary zone keeps the
legacy YAML speaker fallback and the existing `mixer.json` fallback.
Local Spotify and AirPlay receivers feed the primary zone only. `PUT
/api/places` restarts the audio loop so moved speaker slots take effect.
`GET /api/mixer` returns the per-zone layout (`zones`) and prefixed
speaker labels when there is more than one zone. The Mixer screen shows
the zone count and the new route cap rule. README, GUI spec, install
guide and features updated. Verified: zone unit and API tests, WebGUI
unit tests and build, `controlroom.py validate`. Not verified: audio
through Inferno on real Dante hardware (libasound is not in the build
sandbox), and per-zone Spotify/AirPlay receivers (not built).

Breaking: no
Bump: minor
