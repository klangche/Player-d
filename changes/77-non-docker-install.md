Type: enhancement
Summary: Added a non-Docker install for one Player-d zone on a Debian/Ubuntu VM or LXC container. `install/install-zone.sh` builds the zone app, the WebGUI and the pinned native audio components, writes the configuration, and starts a systemd unit. `install/player-d-zone-start` starts the zone, and `docs/install-vm.md` explains VM and LXC setup.
Breaking: none
