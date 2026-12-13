Type: enhancement
Summary: The zone image now carries librespot as a Spotify Connect receiver named after the zone. It writes raw PCM to a named pipe that the zone mixer reads and mixes as the Spotify source, so playback reaches the zone's speaker outputs at the set levels. Now-playing state (track, artist, album, cover, position) is reported by librespot events to `/api/spotify`. The receiver can be turned off by not starting librespot. Live checks (discovery in the Spotify app, playback on the outputs, now playing on the zone page) need a Spotify account and are not run.
Breaking: no
