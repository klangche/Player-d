# Installing Player-d

Player-d is a Docker stack. There are two supported ways to install it,
both from the same file, [`docker-compose.yml`](../docker-compose.yml):

For a Debian/Ubuntu VM or LXC container without Docker, see
[install-vm.md](install-vm.md). Docker stays the main way for many
zones on one host; the VM/LXC install is for one zone.

1. Portainer stack (main way)
2. Docker Compose

The file declares images, volumes, folders, capabilities and settings.
Zones are not declared in it: the stack starts four empty zone slots,
and you name and set up each zone in its web page. The settings are
plain values in the `x-settings` block at the top of the file; edit
them there. There is no `.env` file and no Portainer environment
variable to set. The README shows the same file. Nothing is set up on
the host by hand.

## Requirements

- Linux host with Docker Engine 24+ (Portainer 2.19+ for the Portainer
  way).
- A network interface on the Dante network. Gigabit is required for
  large channel counts.
- Host networking: the stack uses `network_mode: host` for Dante audio,
  the PTP clock and mDNS. Docker Desktop on Windows or macOS does not
  provide this; use a Linux host or VM.
- Host ports: with host networking every service binds its ports
  directly on the host (web port, Dante, PTP, mDNS, Spotify, AirPlay).
  Stop a PTP daemon on the host (for example `ptp4l`) before starting
  the stack. An `avahi-daemon` on the host can stay running.

## 1. Portainer stack

**From the web editor** (main way):

1. Stacks > Add stack, name `player-d`.
2. Build method: Web editor. Paste the YAML from the README (or
   `docker-compose.yml`).
3. Edit the settings at the top. The usual one is `PLAYERD_DANTE_NIC`.
4. Deploy the stack.

**Update:** Stacks > player-d > Update the stack, with "Re-pull image
and redeploy" switched on. With the `latest` tag this moves to the
newest release. Change settings the same way: edit the YAML in the
editor, then Update the stack.

**From the repository:** Build method: Repository, URL
`https://github.com/klangche/Player-d`, reference `refs/heads/main`,
compose path `docker-compose.yml`. This deploys the file with its
default settings; to change a setting, use the web editor instead.

## 2. Docker Compose

```
mkdir player-d && cd player-d
curl -fsSLO https://raw.githubusercontent.com/klangche/Player-d/main/docker-compose.yml
# edit the settings at the top of docker-compose.yml (optional)
docker compose up -d
```

**Update:** `docker compose pull && docker compose up -d`.

## Test build (no Dante network)

Use this to click through the GUI on a laptop or VM that has no Dante
interface. It builds every image from a checkout and runs the stack on
bridge networking, with only the web port published:

```
docker compose -f docker-compose.yml -f docker-compose.test.yml up --build
```

The four slots answer on ports 8080 to 8083. Open `http://localhost:8080`
(set `PLAYERD_TEST_PORT` if 8080 is taken; the other slots follow).
The first start prints the admin password in the log
(`docker compose logs zone-1`). Sign in with it and set your own
password. A "!" on a control means that part is not built yet; click it
for the reason. Settings > Test build status lists everything. The zone
list and the patch table are mock data, but the levels, the active
source, the Dante map and the linked zones save in `/config` and survive
a reload. Nothing reaches a Dante device yet.

## First login

The stack starts four empty zone slots. Each slot has its own IP on the
Dante LAN and its own web page.

1. Read the generated password in the `player-d-zone-1` log:
   - Portainer: Containers > player-d-zone-1 > Logs.
   - Compose: `docker compose logs zone-1`.
2. Open the slot page at `http://192.168.10.11:8080` (or the IP you gave
   slot 1). The Docker host cannot reach its own macvlan containers, so
   open it from another machine on the LAN.
3. Log in and set a new password. The generated password stops working.

## Create a zone

A zone is a slot with a name and speakers. Fill a free slot:

1. Open a free slot page, for example `http://192.168.10.12:8080`.
2. Go to Settings > Zone. Set the name, the Dante name, the channel
   count and the speakers.
3. Select Save zone.

The zone keeps its settings in `/config/zone.json`. The slot number and
IP stay in the YAML. Adding a zone needs only the admin session; it asks
for no extra password. Delete is in the same card, and it asks you to
type the zone name.

A used slot is a zone. A free slot has the name `Zone` and no speakers.
Repeat the steps for another free slot to add another zone.

Lost password: set `PLAYERD_RESET_PASSWORD: "true"` in the YAML and
redeploy. A new password is printed in the log; set it back to
`"false"` after logging in. While `true`, every start (including a host
reboot) prints a new password and the previous one stops working.

Sessions last 30 days and survive a restart. The password hash and the
session hashes are in `/config/auth.json`. Every `/api` call except
`/api/health` and the login calls needs a session. `PLAYERD_ADMIN_PASSWORD`
sets the first password instead of a generated one; use it only for
automated tests, because the value is then in the YAML.

## Settings

All in the `x-settings` block at the top of the YAML. Every service gets
the same values.

| Setting                  | Default    | Meaning                                      |
| ------------------------ | ---------- | -------------------------------------------- |
| `PLAYERD_HTTP_PORT`      | `"8080"`   | Web GUI port                                 |
| `PLAYERD_HOSTNAME`       | `player-d` | mDNS name: `<zone>.<PLAYERD_HOSTNAME>.local` |
| `PLAYERD_DANTE_NIC`      | `eth0`     | Interface on the Dante network               |
| `PLAYERD_SAMPLE_RATE`    | `"48000"`  | `"48000"` or `"96000"`                       |
| `PLAYERD_INPUTS`         | `"2"`      | Dante input channels into each zone (1 to 256) |
| `PLAYERD_LICENSE`        | `""`       | Optional license key text                    |
| `PLAYERD_RESET_PASSWORD` | `"false"`  | `"true"` prints a new admin password on start |
| `TZ`                     | `Etc/UTC`  | Time zone for logs                           |

Keep numbers and `true`/`false` in quotes.

Two more settings are elsewhere in the file:

- Image tag: `:latest` on each slot `image:` line. Change all
  of them to pin a version (for example `:0.3.0`) or to `:dev` for the
  newest beta build from the `dev` branch.
- Data location: `zone-1-data:/config` uses a named volume. For a host
  folder, replace it with an absolute path, for example
  `/opt/player-d/zone-1:/config`.

The network values (port, host name, Dante NIC, sample rate) are set
only in the YAML. Settings > Network shows them read-only; change them
in the YAML and redeploy.

## Images

The images are on GHCR (`ghcr.io/klangche/player-d-*`) for `amd64` and
`arm64`. Tags:

| Tag                  | Published by                         |
| -------------------- | ------------------------------------ |
| `latest`, `<version>` | Release workflow, from `main`       |
| `dev`, `<version>-beta.<n>` | Every merge into `dev`        |

GHCR makes a new package private. Either set each of the five packages
to public (GitHub > Packages > package > Package settings > Change
visibility), or add `ghcr.io` as a registry in Portainer (Registries >
Add registry > Custom, with a GitHub token that has `read:packages`).

## Data and secrets

- All persistent data lives in one location, mounted at `/config` in
  each zone: configuration, the password hash and the license. Back up
  that volume or folder.
- No secret is needed to start. The admin password is generated on the
  first start and only its hash is stored.
- The license key is entered either in Settings or as `PLAYERD_LICENSE`
  in the YAML. A key in the YAML is stored by Portainer as part of the
  stack; leave it empty and use Settings if that is a concern.

## Services

| Service   | Image                               | Role                                        |
| --------- | ----------------------------------- | ------------------------------------------- |
| `zone-1` to `zone-4` | `ghcr.io/klangche/player-d-zone`    | One empty zone slot per service: web page, API, mixer. Name it in its page. |

To add a fifth slot, copy the `zone-4` block in the YAML, change the
number, the Dante name and the IP, and add its volume. Each zone runs
its own receivers in later steps. A source turned off in Settings stays
idle; its container keeps running.
