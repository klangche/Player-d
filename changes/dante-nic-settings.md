Type: Added

Summary: Settings > Network now lists the host network interfaces and lets
the admin pick the Dante NIC. Each option shows the interface name and
IPv4 address. When only one interface is found, the card says to add a
second network card in Proxmox on the Dante bridge. The choice is saved
in `/var/lib/player-d/dante-nic` through `PUT /api/network`; the zone
start script and `player-d-zone doctor` read it, and the start script
gives Statime the same interface. A zone service restart applies the
choice. `player-d-zone setup` removes the saved file so its answer wins.
Verified: zone unit and API tests, WebGUI unit tests and build,
`controlroom.py validate`. Not verified: NIC selection on a real Proxmox
VM with two network cards.

Breaking: no
Bump: minor
