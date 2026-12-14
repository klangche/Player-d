Type: enhancement
Summary: Zone max, mute, per-source and per-speaker levels and the active source now save in the zone app at `/api/levels` (`/config/levels.json`) and load again when the WebGUI opens, so a reload keeps them. Linked-zone levels and the active source were already saved in `/config/groups.json`. Levels are clamped to 0..-60 dB and an unknown source falls back to "dante". The zone list itself stays test-build mock data.
Breaking: no
