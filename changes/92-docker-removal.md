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
with `scripts/build-native.sh` and attaches the files to the beta
pre-release and the release, so removing the image keeps a native build.
The pinned refs are in `scripts/native-refs.sh`, shared by the installer
and CI. The README version block no longer lists release and beta
images. The README, install guide, GUI
specification, `AGENTS.md` and the new `docs/plan-v0.4.md` describe the
VM and LXC install only.

Breaking: yes. The Docker stack, compose files and the zone image are
gone. A Docker install must move to one zone per VM or LXC container
with `install/install-zone.sh`.
