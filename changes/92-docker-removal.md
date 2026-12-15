Type: documentation

Summary: Docker is removed as a product. Player-d is VM first and LXC
second; Docker may return later as a developer tool. Deleted
`docker-compose.yml`, `docker-compose.test.yml`, `zone/Dockerfile`,
`spike/`, `scripts/check-readme-compose.sh`,
`.github/workflows/spike-image.yml`, `.dockerignore` and
`docs/install-vm.md` (merged into `docs/install.md`). CI keeps the test
job only: the zone image job and its `version`, `tags` and `push`
inputs are gone, and `build.yml` is now `test.yml`, so the beta and
release workflows no longer ask for image tags. A new `native.yml` job
builds Inferno, Statime, librespot, shairport-sync and nqptp for amd64
and arm64, each on a runner of its own architecture, and attaches the
files to the beta pre-release and the release, so removing the image
keeps a native build and the arm64 target in the install guide has
binaries too. On pull requests the native build runs only when
`.github/workflows/native.yml`, `scripts/build-native.sh` or
`scripts/native-refs.sh` changes, because the private repository pays for
the minutes; pushes to dev and releases always build it. `ci.yml` has a manual
`workflow_dispatch` trigger so the beta pre-release and the native asset
attach steps can run on a branch before a merge to dev.
The pinned refs are in `scripts/native-refs.sh`, shared by the installer
and CI. The README version block no longer lists release and beta
images. The README, install guide, GUI
specification and `AGENTS.md` describe the VM and LXC install only. The
v0.4 plan document is in its own pull request.

Breaking: yes. The Docker stack, compose files and the zone image are
gone. A Docker install must move to one zone per VM or LXC container
with `install/install-zone.sh`.
