Type: Added

Summary: Build a Debian 12 VM image for Proxmox
(`player-d-zone-<version>-amd64.qcow2`) with the .NET 8 runtime and the
zone package installed, the zone service enabled and cloud-init left in
place. `scripts/build-vm-image.sh` starts from the Debian 12 genericcloud
image, verifies its checksum, grows the disk to 8 GB, installs
`aspnetcore-runtime-8.0` (Microsoft feed) and the zone `.deb`, and resets
cloud-init, the machine-id and the SSH host keys for clean clones.
`native.yml` builds the image after the `.deb` and uploads `vm-amd64`; the
beta pre-release and the release attach it. `docs/install.md` has a
Proxmox VM template section and the README mentions the image. Verified
locally: `sh -n` passes for the script and the workflow YAML is valid.
Not verified: the qcow2 build itself (libguestfs cannot run in this
sandbox), booting it in Proxmox, the arm64 image (not built yet), and the
CI image job.

Breaking: no
