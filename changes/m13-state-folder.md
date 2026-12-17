Type: Changed

Summary: Move the zone state folder default from `/config` to
`/var/lib/player-d` in the app, the installer, the start script and the
install guide. An install that already has `/config` keeps using it, so
existing data stays where it is. `PLAYERD_CONFIG_DIR` still overrides both.
Adds `StateDirectory.Resolve` and tests for the three cases.

Breaking: no
