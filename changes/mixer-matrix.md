Type: Added

Summary: Full Dante mixer matrix (256 x 256). Any Dante input channel
(RX) can feed any speaker output channel (TX) with a level in dB and a
mute. The matrix saves in `/config/mixer.json` and the audio loop reads
it. The matrix is the only Dante input path: no route means no Dante
input reaches that output. New Mixer tab (`/mixer`) with a new design:
the page is the patch field (copper pads on a dark board, mono type,
32 x 32 window, block map, junction panel, patch list), described in
`docs/design-mixer.md`. The zone levels from `/api/levels` now feed the
audio mixer for the current zone, with speaker keys mapped to patch ids,
so the zone sliders reach the audio path. The false "Dante Tx (inputs
into a zone)" feature flag is replaced with the matrix entry; README and
GUI spec updated. Verified: zone API and unit tests, WebGUI unit tests
and build, `controlroom.py validate`, Mixer screen against a local zone
app (login, connect, level, mute, disconnect, save, reload, levels
bridge). Not verified: audio through Inferno on real Dante hardware, and
real Dante devices.

Breaking: no
Bump: minor
