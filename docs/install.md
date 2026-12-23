# Installing Player-d on a VM or LXC container

One Linux VM or LXC container runs the complete Player-d system for a
whole site: every building, floor, room and zone, and all Dante
speakers. This guide installs it on a Debian or Ubuntu machine, VM or
LXC container.

## VM or LXC?

| You want | Use |
| -------- | --- |
| The smallest footprint | LXC (one kernel, less memory) |
| A known, isolated machine | A VM |

LXC starts in about a second and uses less memory than a VM. It passes
the Dante NIC through with a macvlan interface. A VM is the safer choice
when you want a full kernel boundary or your team already manages VM
images.

## What you get

- The zone app and the React WebGUI on a local port.
- Inferno, the virtual Dante soundcard, shared by all zones: each zone
  has its own speaker channels, master, mute and levels.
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

One VM or LXC container per site. Rooms, floors, buildings and zones
are added in the web page under Places; you do not install one machine
per zone. The install command only sets the machine's Dante name, NIC
and channels.

## Install the package (.deb)

CI builds one `.deb` for amd64 and one for arm64 and attaches them to
every beta pre-release and release: `player-d-zone_<version>_<arch>.deb`.
The package ships the built app, WebGUI and native components, so the
target needs no compiler.

```sh
sudo apt-get install -y aspnetcore-runtime-8.0   # Debian 12: see the note below
sudo dpkg -i player-d-zone_<version>_amd64.deb
sudo player-d-zone setup                         # zone name, Dante name, NIC, channels, speakers
sudo systemctl restart player-d-zone
```

Debian 12 needs the Microsoft .NET 8 packages for
`aspnetcore-runtime-8.0`; Ubuntu 24.04 has it in `universe`.

The package installs:

- `/usr/lib/player-d/app` (zone app and WebGUI) and `/usr/bin/player-d-zone`
  (`setup`, `doctor`, start)
- `/usr/bin/statime`, `librespot`, `shairport-sync`, `nqptp`
- `/usr/lib/<triplet>/alsa-lib/libasound_module_pcm_inferno.so`
- `/etc/player-d/zone.env`, `/etc/player-d/statime.toml`, `/etc/asound.conf`
- `/lib/systemd/system/player-d-zone.service`, with the system user
  `player-d`
- state in `/var/lib/player-d` and logs in `/var/log/player-d`

An upgrade with `dpkg -i` keeps the config files and the state folder.

## Proxmox VM template (qcow2)

Every beta pre-release and release also attaches a Debian 12 VM image:
`player-d-zone-<version>-amd64.qcow2`. It has the .NET 8 runtime and the
zone package installed, the zone service enabled and cloud-init in place.
Upload it once to Proxmox as a VM template, then clone one VM for your
site.

Upload `player-d-zone-<version>-amd64.qcow2` to the Proxmox host, for
example with `scp`, then run these commands on the host. Replace `900`
(the template VM ID), `local-lvm` and the version:

```sh
qm create 900 --name player-d-zone-template --memory 2048 --cores 2 \
   --net0 virtio,bridge=vmbr0 --scsihw virtio-scsi-pci --ostype l26
qm importdisk 900 player-d-zone-<version>-amd64.qcow2 local-lvm
qm set 900 --scsi0 local-lvm:vm-900-disk-0 --ide2 local-lvm:cloudinit \
   --boot order=scsi0 --serial0 socket --vga serial0 --agent enabled=1
qm set 900 --ciuser debian --sshkeys ~/.ssh/authorized_keys
qm template 900
```

Use the Cloud-Init tab in the Proxmox web page instead of the `qm set`
login line if you prefer to set the user, password or SSH key there. The
image user is `debian`.

Clone one VM for the site:

```sh
qm clone 900 101 --name player-d --full
```

Start the clone. On first boot cloud-init sets the host name, the login
and DHCP. Then set up the machine:

```sh
ssh debian@<vm-ip>
sudo player-d-zone setup
sudo systemctl restart player-d-zone
```

Notes:

- Add a second network interface on the Dante network in Proxmox
  Hardware. Pick it in `player-d-zone setup`, or later in Settings >
  Network: the list shows each interface name and IPv4 address. Select
  the Dante NIC and restart the zone service.
  Proxmox names NICs `ens18`, `ens19`, not `eth0`.
- Use a bridge for the Dante interface. Do not use NAT; Dante needs
  multicast and PTP on the same LAN.
- The image disk is 8 GB. Grow it in Proxmox Hardware > Disk > Resize
  before you start the VM if you need more room.
- The first boot starts the service with the default `eth0` settings.
  Run `player-d-zone setup` to set the NIC and the zone settings.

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
| `PLAYERD_DANTE_NIC`  | `eth0`       | Interface on the Dante network. A NIC saved in Settings > Network (`/var/lib/player-d/dante-nic`) wins. |
| `PLAYERD_AIRPLAY`    | `0`          | `1` starts the AirPlay timing helper (nqptp). It uses the same ports (UDP 319, 320) as the Dante clock, so do not set it on a Dante machine. AirPlay does not work without it |
| `PLAYERD_HTTP_PORT`  | `8080`       | Web page port                            |
| `PLAYERD_PREFIX`     | `/opt/player-d` | App install folder                    |
| `PLAYERD_CONFIG_DIR` | `/var/lib/player-d` | Zone settings and state (`/config` if it exists) |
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

Check that the host can run a zone. `player-d-zone doctor` checks the
Inferno ALSA plugin, that the Inferno device opens, the PTP clock socket
and statime process, multicast join on the Dante NIC, that port 5353 is
free, and the capabilities `CAP_NET_ADMIN` and `CAP_SYS_NICE`. It prints
pass or FAIL per line and exits 1 when a check fails:

```sh
PLAYERD_DANTE_NIC=eth0 dotnet /opt/player-d/PlayerD.Zone.dll doctor
```

Then open the web page and the Dante controller.

## Update

```sh
cd Player-d
git pull
sudo sh install/install-zone.sh
```

The installer keeps the state folder and `/etc/player-d/zone.env`.

## Data and secrets

- Zone settings and state live in `/var/lib/player-d` (`zone.json`,
  `dante.json`, `groups.json`, `mixer.json`, `levels.json`, `places.json`,
  `auth.json`, and room maps and floor plans in `maps/`). An older install
  that already has `/config` keeps using it. Back up that folder.
- No secret is needed to start. The app generates the admin password on
  the first start.
- A license key is entered in Settings, not in this file.

## Limits

- One VM or LXC container per site. Rooms, floors, buildings and zones
  are unlimited in the web page; the network and the Dante devices set
  the real limit.
- Live Dante, Spotify and AirPlay playback need hardware and accounts.
  These checks were not run. Local Spotify and AirPlay receivers feed
  the primary zone only; per-zone receivers are not built yet.
- The LXC capability and macvlan settings are a starting point. Adjust
  them to your network.
