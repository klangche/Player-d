# Installing one zone on a VM or LXC container

This is the non-Docker install. It runs one Player-d zone on a
Debian or Ubuntu machine, VM or LXC container. Docker stays an option.

Use it when Docker is not available, or when a VM or container is the
usual way to run software in your network.

## Docker, VM or LXC?

Keep both. They solve different jobs, and the zone app is the same code
in both.

| You want | Use |
| -------- | --- |
| Many zones on one machine | Docker Compose or Portainer |
| One zone, and Docker is not allowed | A VM or an LXC container |
| The smallest footprint | LXC (one kernel, less memory) |
| A known, isolated machine | A VM |

LXC is the better non-Docker option for one zone. It starts in about a
second, uses less memory than a VM, and passes the Dante NIC through
with a macvlan interface. A VM is the safer choice when you want a full
kernel boundary or your team already manages VM images.

Docker stays the main way. The stack declares its zone slots, IPs and
settings in one YAML, and the images are built for you. The VM/LXC
install builds from source and runs one zone, so it is more work to set
up.

## What you get

- The zone app and the React WebGUI on a local port.
- Inferno, the virtual Dante soundcard.
- Statime, the PTPv1 clock slave.
- librespot (Spotify Connect), shairport-sync (AirPlay 2) and nqptp.
- A systemd unit that starts the zone on boot.

## Requirements

- Debian 12 (bookworm) or Ubuntu 24.04, amd64 or arm64.
- Root access.
- Network access while the installer runs. It builds from source.
- One network interface on the Dante network. Gigabit is required for
  large channel counts.
- An account and hardware for live Spotify and AirPlay checks.

One zone per VM or LXC container. Two zones need two machines, because
each zone runs its own PTP clock and its own Dante device. The install
is the same as one Docker slot: the zone settings are in the web page,
not in the install command.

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

Open `http://<host>:8080`. The first start prints the admin password in
the log (`journalctl -u player-d-zone`, or the terminal when you start
it by hand). Sign in with it and set your own password.

Check the API. Health needs no login; other calls need a session:

```sh
curl -s http://127.0.0.1:8080/api/health
curl -s -c /tmp/pd.jar -H 'Content-Type: application/json' \
     -d '{"password":"<first-run password>"}' \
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
| `PLAYERD_SAMPLE_RATE`| `48000`      | `48000` or `96000`                       |
| `PLAYERD_DANTE_NIC`  | `eth0`       | Interface on the Dante network           |
| `PLAYERD_HTTP_PORT`  | `8080`       | Web page port                            |
| `PLAYERD_PREFIX`     | `/opt/player-d` | App install folder                    |
| `PLAYERD_CONFIG_DIR` | `/config`    | Zone settings and state                  |
| `PLAYERD_COMPONENTS` | `all`        | `all` or `app` (demo)                    |
| `PLAYERD_NO_SYSTEMD` | `0`          | `1` skips the systemd unit               |

The values are saved in `/etc/player-d/zone.env`. To change a setting
later, edit that file and run `systemctl restart player-d-zone`.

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
curl -s http://127.0.0.1:8080/api/mixer
curl -s http://127.0.0.1:8080/api/airplay
journalctl -u player-d-zone -f
```

Then open the web page and the Dante controller.

## Update

```sh
cd Player-d
git pull
sudo sh install/install-zone.sh
```

The installer keeps `/config` and `/etc/player-d/zone.env`.

## Data and secrets

- Zone settings and state live in `/config` (`zone.json`, `dante.json`,
  `groups.json`, `mixer.json`). Back up that folder.
- No secret is needed to start. The app generates the admin password on
  the first start.
- A license key is entered in Settings, not in this file.

## Limits

- One zone per VM or LXC container.
- Live Dante, Spotify and AirPlay playback need hardware and accounts.
  These checks were not run.
- The LXC capability and macvlan settings are a starting point. Adjust
  them to your network.
