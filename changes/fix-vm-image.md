Type: Fixed

Summary: Make the amd64 VM image (qcow2) job pass in CI. The job passed
`player-d-zone_0.3.0-beta.N_amd64.deb` while nfpm writes the Debian version
`0.3.0~beta.N`, so the workflow now takes the package path from the build
output. `virt-customize` had no DNS in the libguestfs appliance, so the
image build no longer needs guest network: the host downloads the .NET 8
runtime with `dotnet-install.sh`, strips the `aspnetcore-runtime-8.0`
dependency from a copy of the package, and `virt-customize` copies both into
the image and extracts the runtime to `/usr/share/dotnet`. The native CI
job now also runs when `scripts/build-deb.sh` or `scripts/build-vm-image.sh`
change.

Breaking: no
