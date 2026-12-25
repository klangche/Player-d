# Player-d WebGUI specification (v0.2)

Status: draft for owner sign-off. It replaces v0.1 (plan #27, step #28).
No GUI code is written before this document is approved.

Terms:
- **Zone**: a room. It has sources, speakers, a mixer and its own address.
- **Speaker**: one Dante output slot of a zone. It is one Dante Rx
  channel, or an adjacent pair for stereo, on a remote device.
- **Source**: what plays in a zone: the zone's own Spotify, AirPlay or
  Tidal receiver, a Dante input, or the "All zones" feed.
- **All zones**: a built-in system zone. Whatever plays there is mixed
  into every zone as one more source.

## 1. Design language

Sonos-inspired: plain, content first. It takes the style
only; no Sonos logo, fonts, icons or wording.

- Typography: the system sans stack (SF Pro, Segoe UI, system-ui).
  Titles 28/34 px, zone name 19 px, body 17 px, hints 14 px, tabular
  numbers for levels. Weights 400, 550 and 650 carry hierarchy.
- Color: surface, ink and accent from `design/tokens.json`; the other
  shades are derived in `styles.css`. Light and dark themes where cards
  share the background color. One accent for active state, primary
  buttons and level fill: `#2c55ba` on light, `#8ca8f2` on dark. Red is
  left to PANIC and errors.
- Tokens: 4 px grid; radius 16 px cards, 8 px controls and inputs;
  44 px minimum touch target; motion 160 ms `cubic-bezier(0.2, 0.8,
  0.2, 1)`; a 2 px accent focus ring on every control.
- Signature: the zone card. Album art on the left, the zone name with
  three moving bars when it plays, and one dB pill slider. The rest of
  the interface stays quiet around it.
- Surfaces: each zone is its own card. Depth comes from one light
  source at the top left (`design/PHILOSOPHY.md` rules 29-33): raised
  cards and buttons, pressed slider tracks, inputs and current page.
- Controls: rounded-rectangle buttons, wide sliders with a filled track
  and a dB pill that shows the value, 44 px minimum touch targets.
- Motion: 150-250 ms ease-out. No motion when the user sets
  `prefers-reduced-motion`.
- Mobile-first: a single column at 390 px, two columns from 1024 px
  (zone list + zone), a three-pane desktop layout from 1440 px.
- All texts live in one strings file with stable keys. English ships
  first; the second language is open (section 10, #2).

## 2. Navigation

Mobile: a bottom tab bar with Zones, Setup and Settings. Desktop: the
same entries in a left rail. The other screens below are not tabs.

| Screen   | Route              | Content                              |
| -------- | ------------------ | ------------------------------------ |
| Zones    | `/`                | zone cards with now playing, volume  |
| Mixer    | `/mixer`           | full Dante matrix (section 5)        |
| Places   | `/places`          | buildings, floors, rooms, maps, layout |
| Zone     | `/z/:slug`         | zone view (section 4)                |
| Combined zone | `/g/:slug`    | one zone view for a linked group     |
| Setup    | `/setup/dante`     | Dante controller (section 5)         |
|          | `/setup/zones`     | create, rename, delete zones         |
| Settings | `/settings`        | system, account, license (section 6) |
| Login    | `/login`           | section 7                            |

Zone address: opening `<slug>.player-d.local:<port>` or
`<host>:<port>/z/<slug>` shows that zone in **zone mode**:
- No tab bar. Only that zone's view and a link to "All zones".
- Setup and Settings are hidden; they stay reachable from the main
  address.

A combined zone has its own address too: `<slug>.player-d.local` or
`<host>:<port>/g/<slug>`. The main app serves it and mixes its member
zones. A combined zone has no container of its own.

A login is still required. Slugs are made from the zone name and are
unique. They are also mDNS host labels: `a-z`, `0-9` and `-` only, no
leading or trailing `-`, at most 63 characters. Renaming a zone changes
its slug and asks first.

## 3. Zones (home)

```
+--------------------------------------+
| Zones                           (gear)|
|                                       |
| +-----------------------------------+ |
| | [art] All zones                   | |
| |       Nothing playing             | |
| +-----------------------------------+ |
| +-----------------------------------+ |
| | [art] Showroom                    | |
| |       Song - Artist   Spotify  (>)| |
| |       (vol) ===========o------    | |
| +-----------------------------------+ |
| +-----------------------------------+ |
| | [art] Kitchen          AirPlay    | |
| ...                                   |
+--------------------------------------+
| Zones        Setup        Settings   |
+--------------------------------------+
```

- One card per zone, "All zones" pinned first. A zone that has no
  name and no speakers is not shown.
- Each card shows: art, zone name, track and artist, source badge,
  play/pause, and the zone volume (master).
- Tap the card to open the zone. Drag the slider to set the master
  level without opening the zone.
- Empty state (no zones yet): "Patch your first speakers" leads to
  Setup.

## 4. Zone view

```
+--------------------------------------+
| <  Showroom                          |
|                                       |
|          [ large album art ]          |
|        Song title                     |
|        Artist - Album                 |
|        via Spotify on "Showroom"      |
|                                       |
|        (|<)   ( > )   (>|)            |
|   (vol) ================o-----  72    |
|                                       |
| Source   [Spotify] AirPlay Tidal      |
|          Dante in   All zones         |
|                                       |
| Mixer                         (open)  |
| +-----------------------------------+ |
| | Spotify          ======o----  80  | |
| | All zones        ====o------  60  | |
| | Dante in 1       --o--------  20  | |
| +-----------------------------------+ |
| Speakers                              |
| +-----------------------------------+ |
| | Front L+R (Amp-1)  ====o---- 70 M | |
| | Sub (Amp-2)        ======o-- 85 M | |
| | Ceiling 3 (Amp-3)  ===o----- 55 M | |
| +-----------------------------------+ |
+--------------------------------------+
```

- **Now playing**: art, title, artist, album, and which receiver is
  playing.
- **Transport**: prev/play/next. Shown only when the active source
  supports it (Spotify and AirPlay remote control); otherwise hidden,
  never disabled without a reason.
- **Master**: the zone volume in dB (section 4 levels), plus mute. Source
  and speaker levels are trims on top of it. The zone card, the zone
  view and the "All zones" view show the same value.
- **Source chips**: show which sources are live. Spotify, AirPlay and
  Tidal become active when an app plays to the zone; Dante inputs and
  "All zones" are toggled here.
- **Mixer**: one row per active source: level in dB and mute. Collapsed
  on mobile, open on desktop.
- **Speakers**: one row per speaker: name (user label + device), level
  in dB (the trim per speaker model), mute, and a signal dot. A speaker
  is stereo or mono as patched in Setup; a mono speaker shows L, R or
  L+R.
- "All zones" view: the same layout. Its speakers list is replaced by
  one max level per zone. That slider is the zone max: the zone card,
  the zone view and this row share it. The "All zones" max sets every
  zone max at once; a zone change moves the group max to the loudest
  zone.
- Levels: whole dB from 0 dB (full) down to -60 dB; -60 dB is shown as
  -∞ and is silence. The GUI shows dB only, never a percentage. The
  applied gain is zone volume plus source trim plus speaker trim. Sliders send updates
  debounced at about 80 ms; the server echo wins.

## 5. Setup: Dante controller

Used once, to wire the system. Desktop is the target; on mobile it is a
list view.

```
DANTE                               [Scan]   Speakers 18/256  Inputs 2/256
Devices                    | Patch
v Amp-1   192.168.1.20 48k | Rx channel        Zone        Speaker label  Layout
    Rx 1  Rx 2  Rx 3 Rx 4  | Amp-1 Rx 1-2      Showroom    Front          Stereo
v Amp-2   192.168.1.21 48k | Amp-2 Rx 1        Showroom    Sub            Mono L+R
v Mic-in  192.168.1.40 48k | Amp-1 Rx 3        Kitchen     Ceiling        Mono L+R
    Tx 1  Tx 2             | Mic-in Tx 1       Showroom    (input) Dante in 1
```

- Left: discovered devices (name, IP, sample rate, reachable), each
  expandable to its Tx and Rx channels.
- Right: the patch table. Each row binds device channels to a zone:
  - Rx channels become speakers: one channel = a mono speaker, two
    adjacent channels = a stereo speaker.
  - Tx channels become Dante inputs of the zone.
- Patch by dragging a channel onto a zone, or with a picker (device >
  channel > zone). Speaker label and layout are edited inline.
- Rules enforced by the server and shown in the UI:
  - At most 256 speaker channels and 256 input channels in total.
  - One source per Rx channel. A Tx channel may feed several zones.
  - Sample rates must match.
  - Device flow limits are respected; a rejection says which device
    and limit.
- Each row shows the route mode: `managed` (Player-d made the
  subscription) or `advertised` (the user must subscribe on the device,
  in AES67 mode). The UI never claims a route it cannot verify.
- Manual entry (device name + channel) is available when discovery is
  incomplete.

One VM or LXC container runs the complete system: every building, floor,
room and zone, and all Dante speakers. The Dante name and channel count
come from `/etc/player-d/zone.env` (see `docs/install.md`). The Dante
NIC is seeded from that file and can be changed in Settings > Network;
the places, speakers and levels are set in the GUI.

**Places** (`/places`) is the building, floor, room and zone menu:

- Every zone has a building, a floor, a room and a zone name. These four
  fields are required for every new or edited zone; a zone without them
  shows "Not set" until it is edited.
- One room map per room (PNG, JPG or WebP, up to 5 MB) and one floor plan
  per building and floor. On a floor plan, drag each room to its place
  on the plan; linked rooms move together.
- Linked zones sit next to each other with no gap, in the chosen
  direction: north, south, east or west. Without a floor plan, rooms
  wrap side by side or underneath as space fits, and linked rooms still
  have no gap.
- Delete asks for the exact zone name.
- One VM or container covers the whole site. Rooms, floors, buildings and
  zones have no fixed limit.

### Full mixer (`/mixer`)

The Mixer tab is the full Dante matrix: every Dante input channel (RX,
1..256) can feed every speaker output channel (TX, 1..256). Each
junction has a level in dB and a mute. The screen shows a 32 x 32 window
of the matrix, a map of the 32-channel blocks, a junction panel and the
patch list. Each route is capped by the master level of the zone that
owns its output. One app and one Inferno device run every zone: speaker
channels (TX) are allocated to zones in place order and each zone has
its own master, mute and levels. The matrix saves in
`/config/mixer.json` and the audio loop reads it. The matrix is the
only path from Dante inputs to outputs: no route means no Dante input
reaches that output. Local Spotify and AirPlay receivers feed the
primary zone only. The design is described in `docs/design-mixer.md`.

## 6. Settings

Cards, each saved on its own:

| Card     | Content                                                        |
| -------- | -------------------------------------------------------------- |
| Account  | change password and recovery, sign out; admins: users, groups  |
| Network  | editable: Dante NIC, picked from the host network interfaces; a hint says to add a second network card in Proxmox when only one is found. Restart the zone service to apply. Read-only: host name, web port, sample rate (set in `/etc/player-d/zone.env`, see `docs/install.md`); editable: latency |
| Services | Spotify, AirPlay, Tidal: enabled, status, restart; Spotify bitrate |
| Defaults | default levels for new zones and speakers, power-on mute       |
| License  | license holder, edition, issue date, import a license file     |
| System   | version, service status, restart services, download logs       |

## 7. Login and first run

- First visit: the page guides the user to create the super admin (username,
  password of at least 10 characters, three questions and answers) and to
  download a recovery key. Only hashes are stored.
- Sign-in takes a username and a password. Five wrong tries lock that name
  for 5 minutes from that address.
- Admins add users and user groups. Roles: super admin, admin, user+ and
  user (`docs/install.md`, Accounts). The server checks every call.
- A new user picks an own password and recovery data before anything loads.
- Forgotten password: the recovery key, or the three questions.
- The session lasts 30 days on the device, and can be revoked in Settings.
- Reset: `PLAYERD_RESET_PASSWORD=true` in `/etc/player-d/zone.env` and a
  restart removes the super admins and opens the first-visit page again.

### PANIC

- A red PANIC button sits at the top right of every page, the login page
  and the zone links included. It needs no sign-in.
- It mutes every speaker output, on top of the zone levels and mutes.
  Levels changed while it is on are saved and apply when the sound is
  back. A zone or speaker muted on its own stays muted.
- It is one toggle: it stays pressed while the sound is stopped, and a
  second press unmutes. The second click of a double click is ignored.
- An admin picks in Settings which pages have the button: sign in,
  each menu page and each zone link. A page without it still says that
  all sound is stopped. This hides the button; it does not lock the API.
- It stays on after a restart or a power cut.
- API: `GET` (`?page=`), `POST` (stop) and `DELETE` (unmute)
  `/api/panic`; `GET` and `PUT` `/api/panic/pages` (admin).

## 8. State and API boundary

- The server owns all persistent state: zones, slugs, patch, levels,
  mutes, labels, settings and license. The client renders server state
  and sends intent. There are no client-only features.
- Runtime state comes from the server: now playing, source status,
  meters, Dante devices and route status. It is pushed over one
  WebSocket hub.
- Client-only state: the active route, open dialogs, drafts, the slider
  value while dragging, and the theme preference (`localStorage`).
- Steps #30 and #31 run against an in-memory mock with the same client
  interface. Step #33 defines the real REST contract from this
  document.

## 9. Non-goals for v0.2

Multiple user accounts, roles, TLS termination (use a reverse proxy),
EQ, presets, schedules, alarms, music library browsing, a native app.

## 10. Open questions (owner sign-off)

Silence means the proposed default.

| # | Question | Proposed default |
| - | -------- | ---------------- |
| 1 | Do zone addresses (zone mode) require login, or can a showroom zone page be public? | Login required; a per-zone "public control" toggle can come later |
| 2 | Second GUI language | Swedish |
| 3 | Do Spotify/AirPlay/Tidal also show up for "All zones"? | Yes, as "All zones" receivers |
| 4 | Behavior without a license | Full function, "Unlicensed" banner |

## 11. Sign-off

Approved by: (owner) ______________  Date: __________
