Type: enhancement
Summary: Turn `core` into the `zone` app and image, serve zone settings at `/api/zone` (YAML seeds first start, the app then owns `/config/zone.json`), and add a two-zone macvlan sample stack. Dante only: no amps, every Dante device is a speaker mapped freely to zones; zones link freely into any named combined zone and still work alone. Dante manager (Setup) lists speakers, maps and moves them between zones, and adds/removes devices. Levels show dB with +/− steps; zone art shows a spectrogram while audio plays. CI builds the zone image only.
Breaking: no
