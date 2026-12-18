# Plan to finish Player-d (v0.4)

Status: proposal for owner sign-off. Date: 2026-12-13.

Owner decision, 2026-12-18: one VM or LXC container runs the complete
system. One VM supports multiple speakers and, in practice, unlimited
rooms, floors and zones. The separate controller service in section 3,
the "one zone per VM" rule in section 2 and D2 are replaced by this:
the one app owns every building, floor, room and zone. Every zone has a
building, floor, room and zone name (required on new and edited zones),
a room map, an optional floor plan per floor with rooms placed on it,
and a link direction (north, south, east or west). Linked zones sit next
to each other with no gap; other rooms wrap side by side or underneath
as space fits. Built so far: places and room maps/floor plans
(`/api/places`, `/api/places/maps`, Places screen).
This document is the input for the v0.4 plan issue. Each milestone
below becomes one plan issue with sub-issues, one branch and one pull
request per step (AGENTS.md section 6).

## 1. Where the project is

What exists and works today:

- One .NET 8 zone app (`zone/src/PlayerD.Zone`): REST API, admin login
  with first-run password and 30-day sessions, zone settings store,
  Dante device and patch store, linked-zone store, mixer level store,
  and an ALSA mixer loop that reads Inferno RX channels, mixes Dante,
  Spotify and AirPlay, and writes Inferno TX channels.
- Receiver processes: librespot (Spotify Connect) and shairport-sync
  plus nqptp (AirPlay 2), each writing PCM to a named pipe that the
  zone app reads and resamples.
- Inferno (virtual Dante soundcard as an ALSA plugin) and the Statime
  PTPv1 fork, pinned by commit, built into one zone image.
- React WebGUI served by the zone app: zones list, zone view, Dante
  patch screen, settings, login, change password. One token-based style
  sheet, mobile first.
- An installer (`install/install-zone.sh`) that builds everything from
  source for one zone on a Debian/Ubuntu VM or LXC container, plus a
  systemd unit and a start script (`install/player-d-zone-start`).
- CI: zone unit and API tests, WebGUI tests and build, beta pre-release
  on every push to `dev`. CI builds the native components for amd64 and
  arm64 on a runner of each architecture and attaches them to the beta
  and the release (M1.1).

What does not exist yet:

| Missing | Where it shows up |
| --- | --- |
| A controller for many zones. Each slot is an island with its own page. Nothing lists or drives the other zones. | The product promise, "All zones", linked zones |
| Dante discovery and true subscriptions (AES67 or Dante control) | `README.md`, step 8 |
| Proof that audio reaches real Dante hardware, TX and RX | Step 3 |
| Tidal Connect | Step 7 |
| Real linked-zone mixing (the store is written, nothing mixes) | Step 10 |
| mDNS zone addresses `<zone>.player-d.local` and `/z/<slug>` routing to the right zone | `docs/gui-spec.md` section 2 |
| Offline license import | Step 11 |
| Service restart, log download, real metering and spectrum | Step 11, step 3 |
| WebSocket push of runtime state | `docs/gui-spec.md` section 8 |
| The GUI is still mostly mock: levels, speakers, patch rows and now-playing come from `web/src/mock.ts`; only zone settings, patch and groups are saved on the server | `web/src/features.json` |

The GUI reads as complete but is a mock in the important places. This
is the largest hidden gap: the demo is ahead of the product.

## 2. The Docker decision and what it changes

Decision: stop Docker as a product. Ship one zone per LXC container or
VM, and later one Debian package that runs on hardware, in a VM and in
an LXC container. Keep Docker only as an optional developer tool if it
is cheap to keep, or remove it completely.

What this changes:

1. **One host is no longer a stack.** Docker gave four slots, one IP
   each, from one YAML and one command. LXC gives one container per
   zone, created one at a time. "Add a zone" becomes "create one more
   container". The `/setup/zones` free-slot screen no longer has slots
   to fill.
2. **The missing controller becomes mandatory.** With Docker, every
   slot could have been reached from one place. Without Docker, a
   user with six rooms has six machines. A single app that finds all
   zones is now part of the minimum product, not a later extra.
3. **The installer and the package matter more.** `install-zone.sh`
   builds from source on the target. That is acceptable for a demo,
   not for a customer. The package must ship the binaries.
4. **The product install loses its guard rails.** Docker Compose holds
   capabilities, the macvlan and the volumes. In LXC and on hardware
   these become container config and systemd settings that the user
   can get wrong. Documentation and a check command are needed.
5. **Testing gets more expensive.** CI can no longer start four slots
   with one command. Keep a container-based test path for the app
   without Dante (the `PLAYERD_COMPONENTS=app` mode already exists).

Recommendation: Docker is already gone. App tests run with
`PLAYERD_COMPONENTS=app` and the .NET test projects; native builds move
into CI in M1.1.

## 3. Target architecture

Three parts, one job each:

```
browser
  |
  v
player-d-controller   (one per site, VM or LXC)
  - WebGUI
  - mDNS discovery of zones
  - Dante controller: discovery, patch, subscriptions
  - global state: zones, groups/All zones, users, license
  - site-wide settings, logs, update check
        |  HTTP + WebSocket (control only, not audio)
        v
player-d-zone agent   (one per room, VM, LXC or bare metal)
  - local WebGUI for this room
  - zone settings, mixer levels, auth
  - Inferno + Statime, librespot, shairport-sync
  - ALSA mixer loop
```

Why a separate controller:

- A zone stays small and single purpose. It can run on a small box.
- One place owns the GUI, the patch table, the license and the users.
- The site works with one controller and N zones, and a zone still
  works alone if the controller is down.
- It matches the product: a shop or showroom admin opens one address.

Trade-off: two services to install and a protocol to keep compatible.
The alternative (every zone runs a controller and they sync) is more
code and more failure modes. Reject it for v0.4.

Control traffic only. Audio never goes over HTTP. The controller tells
a zone what to play and where to route; the zone does the audio.

## 4. Milestones

Order matters. Each milestone ends in something the owner can see or
measure. Estimates assume one developer and the current pace.

### M0. Record the decision and clean the story (2 days)

- Add the 2026-12-14 decision to `## Project` in `AGENTS.md`: no Docker
  as a product; LXC and VM first; Debian package later; a controller
  service; Tidal cut from v1 (see D3).
- Rewrite `README.md` for the LXC/VM/package story. Remove the compose
  block and "Docker stays the main way".
- `docs/install.md` is the LXC and VM guide. `docs/install-vm.md`
  was merged into it.
- Fix `docs/gui-spec.md` sections 4 and 5: no zone slots in a YAML,
  zones come from discovered agents.
- Docker is gone: `docker-compose.yml`, `docker-compose.test.yml`,
  `zone/Dockerfile`, `spike/`, `scripts/check-readme-compose.sh` and
  the image job in `.github/workflows/build.yml` are deleted. The only
  install path is VM/LXC.
- Check: the install commands in the docs run on a clean Debian 12 VM
  and on an LXC container (owner machine or a test VM), and the links
  in the docs resolve.

### M1. Debian package for one zone, bare metal and VM (2 to 3 weeks)

This is the foundation for everything else.

- M1.1 Build native components in CI once per architecture (done,
  `.github/workflows/native.yml`)
  (Inferno ALSA plugin, Statime, librespot, shairport-sync, nqptp) and
  publish them as release assets. The target no longer needs Rust or a
  C toolchain.
- M1.2 Package with Debian tooling (`debian/` directory and
  `dpkg-buildpackage`, or `nfpm` if the debian directory is too much):
  - `/usr/lib/player-d/` app and `wwwroot`
  - `/usr/lib/<triplet>/alsa-lib/libasound_module_pcm_inferno.so`
  - `/usr/bin/player-d-zone`, `statime`, `librespot`,
    `shairport-sync`, `nqptp`
  - `/etc/asound.conf` or a drop-in under `/etc/alsa/conf.d/`
  - `/etc/player-d/zone.env` and `statime.toml`
  - `/var/lib/player-d/` for state, `/var/log/player-d/` for logs
  - systemd unit `player-d-zone.service` with `AmbientCapabilities`,
    `LimitMEMLOCK`, and a dedicated system user
  - `player-d-zone setup` command that writes `zone.env` from
    questions (zone name, Dante name, NIC, channels, speakers)
- M1.3 Replace `/config` with `/var/lib/player-d` in the app defaults,
  the installer and the docs. Keep `/config` as a fallback when the
  folder exists, so current installs keep their data.
- M1.4 Add `player-d-zone doctor`: checks ALSA plugin present, Inferno
  device opens, PTP socket exists and is fresh, multicast join works,
  port 5353 free, capabilities present. Prints pass or fail per line.
  This is the support tool for LXC and hardware.
- M1.5 Publish `.deb` files for amd64 and arm64 from CI. `dev` builds
  a versioned beta package; `main` builds the release package.
- Checks:
  - `dpkg -i` on a clean Debian 12 VM: service starts, `/api/health`
    answers, first-run password is in the journal.
  - Same package in a Debian 12 LXC container with a macvlan NIC.
  - `player-d-zone doctor` passes in both.
  - Upgrade with `dpkg -i` keeps state in `/var/lib/player-d`.
  - Owner check, needs hardware: the zone appears in Dante
    Controller with its name and channels, and PTP shows as follower.

### M2. Controller service (3 to 4 weeks)

- M2.1 New .NET app `controller/src/PlayerD.Controller`. Shared library
  `shared/PlayerD.Contract` for the zone API types so the two apps
  cannot drift.
- M2.2 Zone discovery: each agent publishes `_playerd-zone._tcp` with
  mDNS (name, id, address, version, channels). The controller browses
  and keeps the list. Manual "add zone by address" as a fallback. New
  agent endpoint `GET /api/agent` returns the same data.
- M2.3 Controller API and state: list of zones, per-zone proxy for
  levels and settings, groups, site settings, users, license. Store in
  one SQLite database or JSON folder, one owner of the state per site.
- M2.4 Move the WebGUI to the controller. The zone agent keeps a
  small local page (login, levels, status) for a technician on site.
  Strip the mock layer from the controller GUI and read real state.
- M2.5 WebSocket hub from controller to browser: zone list, levels,
  now playing, device list, meters.
- Checks:
  - Unit tests for discovery, proxy and state.
  - Integration test with two fake agents on localhost: both appear,
    levels set on the controller reach the agent, a dead agent shows
    as offline and does not take the page down.
  - Owner check on the LAN: two real zones appear within 5 seconds.

### M3. Dante discovery and routing (3 to 4 weeks, highest risk)

Do a 2-day spike first. Do not commit to a design before it.

- M3.1 Spike: verify what Inferno offers for discovery and
  subscriptions, and whether the controller can learn device and
  channel lists from the network. Compare three options:
  1. Inferno / AES67 with Player-d advertising routes and the user
     subscribing in Dante Controller ("advertised" mode, already in
     the GUI spec).
  2. A controller-driven subscription over the Dante control
     protocol, if a usable open implementation exists.
  3. Licensed Audinate DEP later, behind the same interface.
- M3.2 Decision record with the result. If option 2 is not possible,
  ship option 1 in v1 and write it plainly in the GUI: the user makes
  the final subscription in Dante Controller.
- M3.3 Real patch: device list from discovery, RX channels become
  speakers, TX channels become zone inputs, rules from
  `docs/gui-spec.md` section 5 enforced on the server.
- M3.4 Route status per row: `managed` or `advertised`, never claimed
  if not verified.
- Checks: with one Dante amp on the lab network, patch a speaker and
  see it in the zone, then hear audio. Owner hardware needed.

### M4. End-to-end audio (2 weeks, after M3)

- M4.1 TX: Spotify and AirPlay audio leaves the zone on the patched
  TX channels at the right level and speaker layout. Fix the current
  stereo-to-N-channel mapping (mono, stereo, L+R labels).
- M4.2 RX: a Dante input source is mixed into the zone at its level.
- M4.3 Latency and drift: set and document the RX latency; measure
  drift over 30 minutes; resample receivers to the Dante rate with a
  proper resampler instead of linear interpolation.
- M4.4 Real metering: per-source and per-speaker level meters from the
  mixer loop, sent to the controller. Replace the drawn spectrum with
  real data, or drop the spectrum.
- Checks: 30-minute Spotify and AirPlay run with no dropout on real
  hardware; levels measured with Dante Controller; owner listens.

### M5. Many zones: "All zones" and linked zones (2 weeks)

- M5.1 Group model in the controller. A group is a set of zones plus
  one source choice.
- M5.2 Audio for a group: the controller tells each member zone to
  play the same source (Spotify Connect multi-device is not possible,
  so use one zone as the group source and send its mix to the others
  over Dante, or make each zone play the same Dante TX channels).
  Pick one, write it in the issue, keep it simple.
- M5.3 "All zones" becomes a group that always contains every zone.
- M5.4 Addresses: `/g/<slug>` on the controller, `<slug>.<site>.local`
  via Avahi on the controller, and `/z/<slug>` proxied to the right
  zone.
- Checks: two zones, link them, play from Spotify to the group, hear
  both, unlink and confirm each zone keeps playing.

### M6. Tidal (decision first, see D3) (0 or 3 weeks)

Tidal Connect has no open receiver. v1 ships without it.
- AirPlay covers Tidal users in v1 (Tidal app -> AirPlay).
- The built-in player covers lossless playback (FLAC, WAV, ALAC) from
  local files in v1, so lossless is not blocked by cutting Tidal.
- Tidal Connect stays on the later list: it needs a receiver or a
  licence. Revisit when a lossless streaming service is a selling point.

### M7. License, operations and polish (2 to 3 weeks)

- M7.1 Offline license: Ed25519-signed file with holder, edition,
  issue date and a license id. The public key is in the controller.
  Import in Settings, verify locally, show holder and edition. No
  phone home.
- M7.2 Without a license: full function plus an "Unlicensed" banner
  (GUI spec open question 4).
- M7.3 Settings: change password, sign out everywhere, restart a zone
  service, download logs, version and update check.
- M7.4 Zone template and helper: `player-d-zone new` (or a documented
  `lxc-create` + config snippet) that makes a new zone container in
  one command, so "add a zone" is still easy without Docker.
- M7.5 Docs pass: LXC, VM, hardware, network requirements, switch
  notes (macvlan and MAC limits), backup and restore of
  `/var/lib/player-d`, upgrade and rollback.
- Checks: license import accepts a good file and rejects a tampered
  one; restart and log download work from the GUI; the docs commands
  are executed once by the owner.

### M8. Beta and release (1 week, plus soak time)

- M8.1 Test matrix in CI: app tests, WebGUI tests, `.deb` build and
  lint, package install in a Debian container, API smoke test.
- M8.2 Beta on every merge to `dev`: beta `.deb` on the pre-release.
- M8.3 A 2-week soak on real hardware at the owner's site: all zones,
  one week of normal use, one reboot, one upgrade.
- M8.4 Release from `main`: version, release notes from pull request
  titles, `.deb` assets, `READ_ME_FIRST.txt` with install and network
  commands.

## 5. Decisions needed from the owner

Defaults are my recommendation. Silence means the default.

| # | Decision | Default |
| --- | --- | --- |
| D1 | Docker: delete completely, or keep as a developer-only path? | Deleted. No Docker files remain; VM and LXC are the only install paths. Docker may return later as a developer tool. |
| D2 | Add a separate controller service, or keep one app per zone only? | Separate controller. Without it there is no "All zones", no one address for the site, and no Dante controller. |
| D3 | Tidal Connect in v1? | No. AirPlay covers Tidal in v1. The built-in player covers lossless (FLAC, WAV, ALAC) from local files. Tidal Connect stays a later item: it needs a receiver or a licence. |
| D4 | State folder: move from `/config` to `/var/lib/player-d`? | Yes, with a fallback when `/config` exists. |
| D5 | Inferno licensing (GPLv3/AGPLv3) against a commercial lifetime license. | Get legal advice before the first sale. Keep Inferno behind one interface so a licensed Dante stack can replace it. |
| D6 | Packaging tool: `debian/` with `dpkg-buildpackage`, or `nfpm`? | `nfpm` first (one YAML, fast CI). Move to a Debian source package only if a customer needs one. |
| D7 | Does the zone agent keep a local GUI? | Yes, small: login, levels, status. The controller has the full GUI. |
| D8 | Playback when more than one source is available? | Per zone, only one source plays at a time (Spotify Connect, AirPlay, built-in player or Dante input). A new source stops the others in that zone. Zones play on their own by default; zones in a group play the same source. |
| D9 | Clock source for Dante sync? | A Dante device on the network is the PTP grandmaster. The zone is always a follower. `player-d-zone doctor` checks the PTP socket is fresh. If no Dante clock is present, audio does not run. |

## 6. Risks

1. **Dante routing is the top risk.** Inferno is alpha quality, has no
   AES67, and subscriptions may not be controllable without Audinate.
   M3 exists to find this out early and cheaply. If it fails, the
   product becomes "advertised routes plus Dante Controller", which is
   still sellable but is a different promise.
2. **LXC and PTP.** PTP needs raw sockets and capabilities. The
   container config must keep `CAP_NET_ADMIN` and `CAP_SYS_NICE` and
   must not block the clock syscalls. Multicast over macvlan depends on
   the switch. `player-d-zone doctor` plus a documented config reduce
   support load, but cannot remove it.
3. **One zone per machine limits the 256 x 256 promise.** Per zone the
   limit is fine. A site with many rooms needs many machines. Say this
   in the README and size the hardware in the docs.
4. **The GUI is a mock in the places that matter.** M2.4 and M4.4 are
   not cosmetic; budget real time for them.
5. **Two services, one protocol.** Version the agent API from day one
   (`/api/agent` with a version field) and let the controller refuse a
   zone that is too old, with a clear message.
6. **No hardware test in CI.** Audio and Dante need the owner's lab.
   Every audio milestone ends with an owner check, not a CI job.

## 7. Order and rough size

| Milestone | Weeks | Can run in parallel with |
| --- | --- | --- |
| M0 docs and decision | 0.5 | - |
| M1 Debian package | 2 to 3 | - |
| M2 controller | 3 to 4 | M3 spike |
| M3 Dante discovery and routing | 3 to 4 | M2 |
| M4 end-to-end audio | 2 | M5 design |
| M5 many zones | 2 | M7 license |
| M6 Tidal | 0 (cut) | - |
| M7 license and operations | 2 to 3 | M5 |
| M8 beta and release | 1 + soak | - |

Total: about 14 to 18 weeks for one developer, with hardware access.
A first sellable v1 needs M0 to M2, M4, M7 and M8; M3 option 1 and M5
can follow in v1.1 if the Dante spike goes badly.

## 8. Definition of done for v1

- One `.deb` installs one zone on Debian 12, bare metal, VM or LXC,
  with no compiler on the target.
- One `.deb` installs the controller. It finds every zone on the LAN.
- The controller GUI shows real state, sets levels, patches speakers,
  and gives each zone and each group its own address.
- Spotify Connect and AirPlay play through a real Dante speaker at the
  set level, and one Dante input plays into a zone.
- "All zones" plays to every zone.
- The license imports offline and shows the holder.
- Upgrade keeps settings; the user can back up and restore one folder.
- The README describes only what was verified, and it says what was
  not verified.
