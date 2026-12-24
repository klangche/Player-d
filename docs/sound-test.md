# Sound test

Goal: hear Spotify from one Dante speaker. Do this before anything else.
It takes about 20 minutes after the install.

## You need

- Player-d installed ([install.md](install.md)), wired to the Dante
  network.
- One Dante speaker or Dante-to-analog adapter (for example a Dante
  AVIO) on the same network.
- A computer with Dante Controller.
- A phone with Spotify Premium on a network that can reach Player-d.

Keep AirPlay off (`PLAYERD_AIRPLAY=0`, the default).

## Steps

1. On the Player-d machine, run `sudo player-d-zone doctor`. Every line
   should say pass. (ISO and `.deb` installs.)
2. In the web page, open Places and check the zone name.
3. Open Speakers. Add the Dante speaker (name and channel count), then
   map its channel to the zone. Note the value under Send from, for
   example `TX 1`.
4. In Dante Controller, check that the Player-d device appears (default
   name `pd-zone`). Subscribe the speaker's receive channel to that
   transmit channel. The subscription should turn green.
5. Set the zone volume to about -30 dB and the speaker's own volume low.
6. In Spotify, choose the device with the zone's name and play.
7. Raise the zone volume until you hear it.

## Result

| Check | Expected |
| ----- | -------- |
| Dante Controller shows Player-d | yes, within a minute of start |
| Subscription | green |
| Spotify lists the zone | yes |
| Sound | clean, no stutter for 10 minutes |
| Zone page | shows the track |

## If it fails

Send these with a note of the step that failed:

```sh
sudo player-d-zone doctor
sudo journalctl -u player-d-zone -b > player-d.log
ip -br addr
```

| Symptom | Look at |
| ------- | ------- |
| Player-d not in Dante Controller | Network card: rerun `sudo player-d-zone setup`, then `sudo systemctl restart player-d-zone`. A VM needs a bridged card. |
| Subscription not green | A Dante clock master must be on the network; any Dante device can be it. |
| Zone not in Spotify | Phone and Player-d must be on the same network, or routed with mDNS. |
| Green, but silent | Zone or speaker muted; the Mixer page shows whether the audio loop runs. |
