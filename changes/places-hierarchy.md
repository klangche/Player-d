Type: Added

Summary: One VM or LXC container now runs the complete system: multiple
speakers and, in practice, unlimited buildings, floors, rooms and zones.
The README and install guide no longer say "one zone per machine". New
Places screen (`/places`) and zone-app endpoints (`/api/places`,
`/api/places/maps`): every zone has a building, floor, room and zone
name, and all four are required for every new or edited zone. Room maps
and floor plans (PNG, JPG or WebP, up to 5 MB) save in the maps folder.
Linked zones sit next to each other with no gap in the chosen direction
(north, south, east or west); other rooms wrap side by side or underneath
as space fits. On a floor plan, rooms are dragged to their place on the
plan. Places and plans save in `/var/lib/player-d/places.json`. Docs
updated: `README.md`, `docs/install.md`, `docs/gui-spec.md`,
`docs/plan-v0.4.md`. Verified: zone API tests, WebGUI unit tests and
build, `controlroom.py validate`. Not verified: `dpkg -i` on a clean VM,
the Proxmox qcow2 boot, and use on a real site.

Breaking: no
Bump: minor
