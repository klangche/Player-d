Type: Added

Summary: Build and publish one Debian package per architecture:
`packaging/nfpm.yaml` (nfpm), `scripts/build-deb.sh`, a package systemd
unit with the `player-d` system user, a postinstall script, and the
`player-d-zone` command (`setup`, `doctor`, start). `native.yml` now runs
the package build after the native components on amd64 and arm64 and
uploads `player-d-zone_<version>_<arch>.deb`; the beta pre-release and the
release attach both `.deb` files. The install guide has a package
section and the README mentions it. Verified locally: the script builds a
`.deb` with stub native files and `dpkg-deb` shows the expected layout;
`player-d-zone setup` writes `zone.env`. Not verified: `dpkg -i` on a
clean VM or LXC container, and the CI package job.

Breaking: no
