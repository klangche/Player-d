# Installing Player-d

One machine runs Player-d for a whole site: every building, floor, room
and zone, and all Dante speakers. Install it from the ISO, on a virtual
machine or on real hardware.

To check that sound works, follow [sound-test.md](sound-test.md) after
the install.

## Install from the ISO (recommended)

The file is `player-d-<version>-amd64.iso`, attached to every beta
pre-release and release. It is a Debian 12 installer that also installs
Player-d and everything it needs, without a network connection.

You need a 64-bit Intel or AMD machine (or VM) with 2 cores, 2 GB
memory, a 16 GB disk and a wired network card on the Dante network.

- **Hardware:** write the ISO to a USB stick (for example with
  balenaEtcher or `dd`) and boot from it.
- **Proxmox:** upload the ISO, then create a VM with it as the CD drive.
  Use a bridge for the network card, not NAT: Dante needs multicast and
  PTP on the same LAN.

The adapter you pick in the installer is used as you set it up there. Every
other wired or USB adapter gets DHCP, or a 169.254 address when there is no
DHCP server. To set one up by hand, add it to `/etc/network/interfaces` and
restart the machine. With more than one adapter, pick the Dante one in
Settings > Network. A USB adapter works when Debian 12 has its driver and
firmware.

The installer asks for language, time zone, network, users, passwords
and disk. The disk you choose is erased. Leave the root password empty,
so your user gets `sudo`. (If you set one, use `su -` and leave out
`sudo`.) When it has restarted, sign in on the console and run:

```sh
sudo player-d-zone setup              # zone name, Dante name, network card, channels
                                      # (after speakers are mapped, only the card changes)
sudo systemctl restart player-d-zone
```

Open `http://<machine address>:8080` and create the super admin: username,
password and three recovery questions. Download the recovery key it shows.

## Install the package (.deb)

CI builds one `.deb` for amd64 and one for arm64 and attaches them to
every beta pre-release and release: `player-d-zone_<version>_<arch>.deb`.
The package ships the built app, WebGUI and native components, so the
target needs no compiler.

```sh
sudo apt-get install -y ./player-d-zone_<version>_amd64.deb   # see the .NET note below
sudo player-d-zone setup                         # zone name, Dante name, NIC, channels, speakers
sudo systemctl restart player-d-zone
```

The package is built for Debian 12. It needs `aspnetcore-runtime-8.0`
from the Microsoft package repository. Add that repository first.

The package installs:

- `/usr/lib/player-d/app` (zone app and WebGUI) and `/usr/bin/player-d-zone`
  (`setup`, `doctor`, start)
- `/usr/bin/statime`, `librespot`, `shairport-sync`, `nqptp`
- `/usr/lib/<triplet>/alsa-lib/libasound_module_pcm_inferno.so`
- `/etc/player-d/zone.env`, `/etc/player-d/statime.toml`, `/etc/asound.conf`
- `/lib/systemd/system/player-d-zone.service`, with the system user
  `player-d`
- state in `/var/lib/player-d`; logs in the journal
  (`journalctl -u player-d-zone`)

An upgrade keeps the config files and the state folder.

## Requirements for a manual install

The ISO needs none of this. The sections below install on an existing
Linux machine or container.

## Quick demo (no Dante hardware)

This builds the app and the WebGUI only. The mixer logs a device error
and retries, but the web page and the API work. Use it to look at the
GUI on a laptop or VM.

```sh
git clone https://github.com/klangche/Player-d
cd Player-d
sudo PLAYERD_COMPONENTS=app PLAYERD_NO_SYSTEMD=1 sh install/install-zone.sh
sudo /usr/local/bin/player-d-zone-start
```

Open `http://<host>:8080` and create the super admin (see
[Accounts](#accounts)).

Check the API. Health needs no login; other calls need a session:

```sh
curl -s http://127.0.0.1:8080/api/health
curl -s -c /tmp/pd.jar -H 'Content-Type: application/json' \
     -d '{"username":"<name>","password":"<your password>"}' \
     http://127.0.0.1:8080/api/auth/login
curl -s -b /tmp/pd.jar http://127.0.0.1:8080/api/airplay
```

## Full install

```sh
git clone https://github.com/klangche/Player-d
cd Player-d
sudo PLAYERD_ZONE_NAME=Kitchen \
     PLAYERD_DANTE_NAME=pd-kitchen \
     PLAYERD_DANTE_NIC=eth0 \
     PLAYERD_SPEAKERS="Ceiling L,Ceiling R,Sub" \
     sh install/install-zone.sh
```

The installer:

1. Installs the system packages.
2. Installs the .NET 8 SDK and Node.js 22 if they are missing.
3. Installs Rust and builds Inferno, Statime, librespot,
   shairport-sync and nqptp from pinned sources.
4. Publishes the zone app and builds the WebGUI.
5. Writes `/etc/asound.conf`, `/etc/player-d/statime.toml` and
   `/etc/player-d/zone.env`.
6. Installs and starts `player-d-zone.service`.

The build takes a while. The sources are cached in `/tmp/player-d-build`,
so a second run is faster.

## Settings

Set these as environment variables before you run the installer.

| Setting              | Default      | Meaning                                  |
| -------------------- | ------------ | ---------------------------------------- |
| `PLAYERD_ZONE_NAME`  | `Zone`       | Name in the web page and in Spotify/AirPlay |
| `PLAYERD_DANTE_NAME` | `pd-zone`    | Dante device name                        |
| `PLAYERD_CHANNELS`   | `2`          | Speaker output channels (TX)             |
| `PLAYERD_SPEAKERS`   | `Main`       | Comma-separated speaker names            |
| `PLAYERD_INPUTS`     | `2`          | Dante input channels (RX)                |
| `PLAYERD_SAMPLE_RATE`| `48000`      | `44100`, `48000` or `96000`                       |
| `PLAYERD_DANTE_NIC`  | `eth0`       | Interface on the Dante network. A NIC saved in Settings > Network (`/var/lib/player-d/dante-nic`) wins. |
| `PLAYERD_AIRPLAY`    | `0`          | `1` starts the AirPlay timing helper (nqptp). It uses the same ports (UDP 319, 320) as the Dante clock, so do not set it on a Dante machine. AirPlay does not work without it |
| `PLAYERD_HTTP_PORT`  | `8080`       | Web page port                            |
| `PLAYERD_PREFIX`     | `/opt/player-d` | App install folder                    |
| `PLAYERD_CONFIG_DIR` | `/var/lib/player-d` | Zone settings and state (`/config` if it exists) |
| `PLAYERD_COMPONENTS` | `all`        | `all` or `app` (demo)                    |
| `PLAYERD_NO_SYSTEMD` | `0`          | `1` skips the systemd unit               |

The values are saved in `/etc/player-d/zone.env`. The zone name, Dante
name, channels, speakers and port are read from it on the first start
only. Later, change the zone name in Places and the Dante name, channels
and speakers in Settings > Zone. For
other settings, edit the file and run `systemctl restart player-d-zone`.

## VM setup

1. Install Debian 12 or Ubuntu 24.04.
2. Give the VM a network interface on the Dante network.
3. Install git and clone the repository.
4. Run the installer as shown above.

The VM must use the Dante interface directly. Bridged networking is
fine. NAT is not, because Dante uses multicast and PTP.

## LXC setup

Create a Debian container and give it the Dante NIC.

```sh
sudo apt install lxc
sudo lxc-create -n player-d -t download -- -d debian -r bookworm -a amd64
```

Edit `/var/lib/lxc/player-d/config`:

```ini
# Keep the capabilities that PTP and real-time audio need.
lxc.cap.drop =

# One macvlan interface on the Dante network.
lxc.net.0.type = macvlan
lxc.net.0.macvlan.mode = bridge
lxc.net.0.link = eth0
lxc.net.0.flags = up
lxc.net.0.ipv4.address = 192.168.10.20/24
lxc.net.0.ipv4.gateway = 192.168.10.1
```

Start the container, enter it, and run the installer:

```sh
sudo lxc-start -n player-d
sudo lxc-attach -n player-d
apt-get update && apt-get install -y git
git clone https://github.com/klangche/Player-d
cd Player-d
sh install/install-zone.sh
```

The web page is at `http://192.168.10.20:8080` from another machine on
that LAN. A macvlan interface cannot reach its own host.

If the container uses a bridge for management, add a second interface
for Dante. Keep the Dante interface on a macvlan or physical link.

## First start and checks

```sh
systemctl status player-d-zone
curl -s http://127.0.0.1:8080/api/health
journalctl -u player-d-zone -f
```

Check that the host can run a zone. `player-d-zone doctor` checks the
Inferno ALSA plugin, that the Inferno device opens, the PTP clock socket
and statime process, multicast join on the Dante NIC, that port 5353 is
free, and the capabilities `CAP_NET_ADMIN` and `CAP_SYS_NICE`. It prints
pass or FAIL per line and exits 1 when a check fails:

```sh
PLAYERD_DANTE_NIC=eth0 dotnet /opt/player-d/app/PlayerD.Zone.dll doctor
```

With the ISO or the `.deb`, run `sudo player-d-zone doctor` instead.
Then open the web page and Dante Controller.

## Update

```sh
cd Player-d
git pull
sudo sh install/install-zone.sh
```

The installer keeps the state folder but writes `/etc/player-d/zone.env`
again, so pass your settings again, including `PLAYERD_DANTE_NIC`.

## Accounts

The first visit to the web page creates the super admin. Do it right after
the install: until then, anyone on the network can. To require a code, set
`PLAYERD_ADMIN_PASSWORD=<code>` in `/etc/player-d/zone.env` before the
first visit; the setup page then asks for it.

| Role        | May                                                        |
| ----------- | ---------------------------------------------------------- |
| User        | zone volume, mute and source                               |
| User+       | also the mixer and linked zones                            |
| Admin       | also places, speakers, zone and network, users and User+   |
| Super admin | also admins and super admins                               |

Admins create users in Settings, with a temporary password the user
replaces at the first sign-in. A user group gives its members a role.

Forgotten password: use "Forgot password or username" on the sign-in page,
with the recovery key (it also tells the username) or the three questions.
When every super admin is locked out, set `PLAYERD_RESET_PASSWORD=true` in
`/etc/player-d/zone.env`, restart `player-d-zone`, and create a new super
admin on the web page. Other users stay. Remove the line afterwards.

An upgraded install keeps its admin password: sign in as `admin` and add
the recovery questions.

## Data and secrets

- Zone settings and state live in `/var/lib/player-d` (`zone.json`,
  `dante.json`, `groups.json`, `mixer.json`, `levels.json`, `places.json`,
  `auth.accounts.json`, and room maps and floor plans in `maps/`). An older install
  that already has `/config` keeps using it. Back up that folder.
- No secret is needed to start. The first visitor of the web page creates
  the super admin, so do that right after the install.
- Licensing is not built yet.

## Limits

- One machine per site. Rooms, floors, buildings and zones are added in
  the web page; the network and the Dante devices set the real limit.
- Every zone has its own Spotify device, named after the zone. AirPlay
  is for the primary zone only and is off by default, because it needs
  the same ports (UDP 319 and 320) as the Dante clock.
- Player-d does not set Dante subscriptions. Use Dante Controller.
- Not yet tested on Dante hardware.
- The LXC settings are a starting point. Adjust them to your network.
