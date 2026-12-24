Type: Added

Summary: Add `player-d-zone doctor` (Program argument `doctor`). It checks
the Inferno ALSA plugin, that the Inferno device opens, the PTP clock
socket and the statime process, multicast join on the Dante NIC, that
port 5353 is free, and the CAP_NET_ADMIN and CAP_SYS_NICE capabilities.
It prints pass or FAIL per line, changes nothing, and exits 1 when a
check fails. Docs list the command. Unit tests cover the helpers.

Breaking: no
