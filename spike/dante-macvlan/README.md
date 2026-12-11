# Spike: one Dante device per container on macvlan (#49)

Throwaway material for step 1 of the v0.3 plan (#48). Not part of the
product stack.

Two containers, `pd-zone-a` and `pd-zone-b`, each with its own IP and
MAC address on a Docker macvlan network on the Dante interface. Each
container runs:

- **Statime** (PTPv1 fork): one PTP slave per zone, clocked by the Dante
  network, software timestamps. It exports the media clock on
  `/tmp/ptp-usrvclock`.
- **Inferno**: the open Dante stack, as an ALSA device. It advertises
  the zone name as a Dante device with 8 receive and 0 transmit
  channels.
- **arecord**: keeps the ALSA device open (the device exists only while
  an app holds it) and writes received audio to
  `record/<zone>.raw` as 8-channel s32le at 48 kHz.

Why the ALSA plugin and not `inferno2pipe`: the plugin is the base for
the zone later, which must both receive (external Dante sources) and
transmit (Spotify/AirPlay to Dante speakers). `inferno2pipe` only
receives.

## Run

On a Linux host with Docker, attached to the Dante network:

1. Put the IPs in the Dante subnet. They must be free and outside any
   DHCP range. Set `DANTE_NIC` if the interface is not `eth0`.
2. Build and start (the Rust builds take a while):

   ```
   DANTE_NIC=eth0 DANTE_SUBNET=192.168.10.0/24 \
   ZONE_A_IP=192.168.10.51 ZONE_B_IP=192.168.10.52 \
   docker compose build
   docker compose up -d
   ```

3. Check the logs: `docker compose logs -f zone-a`. The clock daemon
   starts first, then Inferno, then arecord.
4. On **another machine** on the same LAN, open Audinate Dante
   Controller. `pd-zone-a` and `pd-zone-b` must appear, each with its
   own IP.

The Docker host cannot reach its own macvlan containers. Use another
machine for Dante Controller and for the zone web pages. This is a
Docker limit, not a bug in the spike.

## Check for #49

1. In Dante Controller, subscribe any Dante source (for example a
   Dante AVIO input) to RX channels 1-8 of `pd-zone-a`. Do the same for
   `pd-zone-b`. Use a second source or the same source if multicast is
   not used.
2. Look at the clock status in Dante Controller: each zone must be a
   follower and locked.
3. Check the received audio:

   ```
   ls -l record/
   ffmpeg -f s32le -ar 48000 -ac 8 -i record/pd-zone-a.raw \
     -af astats -f null -
   ```

   Use the same command for `pd-zone-b`. A signal (not only silence)
   and a stable sample count are a pass.
4. Stop with `docker compose down`. The raw files stay in `record/`.

A 1-minute recording is about 92 MB (8 channels, 32-bit, 48 kHz). Keep
the test short.

## Findings so far

These come from the Inferno and Statime documentation and source, not
from a live run on Dante hardware. This environment has no Docker, no
Dante interface and no Dante Controller, so the spike was written but
not built or run here.

1. **PTP is the main open risk.** This spike runs one Statime slave in
   every zone container. That keeps each Dante device independent, but
   it costs CPU and gives each device its own clock offset. A shared
   clock (one Statime on the host NIC, one `usrvclock` socket shared
   with the containers) may work as well because the audio and the
   clock use the same physical NIC. Test both before step 2. Software
   timestamps are the safe default here; hardware timestamps need the
   host PTP device (`/dev/ptp0`) and are not tested.
   The `usrvclock` socket is in `/tmp`, so each container needs its own
   `/tmp`. Do not share it.
2. **One PTP slave per device is expected by Dante.** Each container
   elects its own follower state. The showroom network has one PTP
   leader; every Inferno device follows it.
3. **macvlan gives each zone a real LAN IP and MAC.** Dante Controller
   and the zone web pages are reachable from the LAN. mDNS (5353) and
   Dante multicast must cross macvlan; the spike uses fixed IPs, so
   DHCP is not involved.
4. **The main app cannot reach macvlan zones from host networking.**
   A host cannot route to its own macvlan containers. If `main` keeps
   `network_mode: host`, its API calls to zone containers will fail.
   Options: run `main` on the macvlan network too, or add a second
   bridge network just for control traffic. Decide before step 2.
5. **Capabilities.** `NET_ADMIN` for PTP/multicast, `SYS_NICE` and
   `rtprio`/`memlock` for audio threads. `SYS_TIME` is not needed while
   the virtual clock is used. Root is needed for PTP ports 319/320.
6. **State.** Inferno stores its state under
   `/root/.local/state/inferno_aoip`; each zone needs its own volume,
   otherwise two containers write the same state.
7. **Dante device ID** defaults to `0000<IP>0000` in Inferno. Fixed IPs
   keep it stable. If the IPs change, Dante Controller sees a new
   device.
8. **Resources.** The Inferno README reports about 12 MB of RAM per
   device; CPU per device was not measured. 256 x 256 channels is the
   product target, not tested here.
9. **Licensing.** Inferno is GPLv3-or-AGPLv3. Statime is
   Apache-2.0/MIT. Inferno also warns that Dante uses Audinate patents.
   This matters for a commercial lifetime license and needs a decision
   by the owner, not this spike.
10. **Inferno limits:** no AES67, no Dante Domain Manager, no
    configurable channel names in Dante Controller, alpha quality.
11. **Switch port security:** macvlan puts several MAC addresses behind
    one switch port. Most Dante switches accept this; a port with MAC
    limiting will not.

## Not verified

- Build of the Rust images (not run here).
- Device discovery in Dante Controller.
- PTP lock over macvlan with software timestamps.
- Audio to file, channel count and sample rate.
- CPU and RAM per device, and the 256-channel target.

## After the spike

Write the result in issue #49. If devices appear and audio is clean,
step 2 (#50) can build the zone app on this shape: one container per
zone, macvlan, Statime inside, Inferno inside, control channel decided
from finding 4.
