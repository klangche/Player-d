#!/bin/sh
# Install the Player-d ISO in a QEMU VM with no questions, boot the disk and
# check that the zone answers. CI runs this; it needs KVM to be quick.
#
#   scripts/test-iso.sh <iso>
#
# Needs: qemu-system-x86, qemu-utils, xorriso, python3, curl.
set -eu

iso="${1:?usage: test-iso.sh <iso>}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
work="${WORK_DIR:-/tmp/player-d-iso-test}"
accel="-enable-kvm -cpu host"
[ -w /dev/kvm ] || accel="-accel tcg"

rm -rf "$work"
mkdir -p "$work/http"

# The real preseed plus the answers a person would give. Only for this test.
{
    grep -v '^d-i preseed/late_command' "$repo/packaging/iso/preseed.cfg"
    cat <<'ANSWERS'
d-i passwd/root-login boolean false
d-i passwd/user-fullname string Test
d-i passwd/username string test
d-i passwd/user-password password test-only-password
d-i passwd/user-password-again password test-only-password
d-i time/zone string UTC
d-i partman-auto/method string regular
d-i partman-auto/choose_recipe select atomic
d-i partman-partitioning/confirm_write_new_label boolean true
d-i partman/choose_partition select finish
d-i partman/confirm boolean true
d-i partman/confirm_nooverwrite boolean true
d-i apt-setup/use_mirror boolean false
d-i apt-setup/cdrom/set-first boolean false
d-i apt-setup/services-select multiselect
d-i grub-installer/bootdev string default
d-i grub-installer/only_debian boolean true
d-i finish-install/reboot_in_progress note
d-i debian-installer/exit/poweroff boolean true
ANSWERS
    # Copy the installer's own log to the serial console, so a stuck install
    # shows the question or step it stopped at.
    echo 'd-i preseed/early_command string tail -f /var/log/syslog > /dev/ttyS0 2>&1 &'
    # After the real install step, print the zone log to the serial console.
    printf '%s && printf "%%s\\n" "[Unit]" "After=player-d-zone.service" "[Service]" "ExecStart=/bin/sh -c '\''sleep 40; journalctl -u player-d-zone --no-pager > /dev/ttyS0; ip -4 -o addr > /dev/ttyS0; ip -4 route show default > /dev/ttyS0'\''" "[Install]" "WantedBy=multi-user.target" > /target/etc/systemd/system/pd-test-log.service && in-target systemctl enable pd-test-log.service\n' \
        "$(grep '^d-i preseed/late_command' "$repo/packaging/iso/preseed.cfg")"
} > "$work/http/test.cfg"

xorriso -osirrox on -indev "$iso" -extract /install.amd/vmlinuz "$work/vmlinuz" -extract /install.amd/initrd.gz "$work/initrd.gz"
qemu-img create -f qcow2 "$work/disk.qcow2" 16G >/dev/null

(cd "$work/http" && exec python3 -m http.server 8000 --bind 127.0.0.1 >/dev/null 2>&1) &
http=$!
vm=""
trap 'kill $http $vm ${watch:-} 2>/dev/null || true' EXIT

echo "Installing"
# A failed step leaves the installer asking what to do. Stop the VM then,
# instead of waiting for the time limit.
(
    while sleep 20; do
        grep -a -q 'INPUT critical preseed/command_failed' "$work/install.log" 2>/dev/null &&
            { echo "a command in the installer failed" > "$work/failed"; pkill -f "$work/disk.qcow2"; break; }
    done
) &
watch=$!
timeout 1800 qemu-system-x86_64 $accel -m 2048 -smp 2 -nographic -no-reboot \
    -drive "file=$work/disk.qcow2,if=virtio" -cdrom "$iso" \
    -netdev user,id=n0 -device virtio-net-pci,netdev=n0 \
    -kernel "$work/vmlinuz" -initrd "$work/initrd.gz" \
    -append "console=ttyS0 DEBCONF_DEBUG=5 auto=true priority=critical locale=en_US.UTF-8 keymap=us url=http://10.0.2.2:8000/test.cfg ---" \
    > "$work/install.log" 2>&1 || {
    # Without the screen control codes, so the log can be read.
    sed 's/\x1b\[[0-9;?]*[A-Za-z]//g; s/\x1b[()][A-Z0-9]//g' "$work/install.log" | grep -a -v '\*installer' | tail -c 30000
    exit 1
}
kill "$watch" 2>/dev/null || true
if [ -f "$work/failed" ]; then
    sed 's/\x1b\[[0-9;?]*[A-Za-z]//g; s/\x1b[()][A-Z0-9]//g' "$work/install.log" | grep -a -v '\*installer' | tail -c 30000
    exit 1
fi

echo "Booting the installed disk"
# A second adapter, a USB one and one without a DHCP server, none of which
# the installer saw.
qemu-system-x86_64 $accel -m 2048 -smp 2 -display none -serial "file:$work/boot.log" \
    -drive "file=$work/disk.qcow2,if=virtio" \
    -netdev user,id=n0,hostfwd=tcp:127.0.0.1:18080-:8080 -device virtio-net-pci,netdev=n0 \
    -netdev user,id=n1,net=10.0.3.0/24 -device virtio-net-pci,netdev=n1 \
    -device qemu-xhci -netdev user,id=n2,net=10.0.4.0/24 -device usb-net,netdev=n2 \
    -netdev hubport,id=n3,hubid=0 -device virtio-net-pci,netdev=n3 &
vm=$!

i=0
until curl -fsS http://127.0.0.1:18080/api/health; do
    i=$((i + 1))
    [ "$i" -lt 120 ] || { echo "the zone did not answer"; tail -c 4000 "$work/boot.log"; exit 1; }
    sleep 5
done
echo
sleep 60
echo "Zone log:"
grep -a -i -E "player|statime|inferno|dante|fail|error|password" "$work/boot.log" | sed 's/\(password for zone .*: \)[^ ]*/\1***/' | tail -60
# The extra adapters must have an address by now, and the way out must still be
# the installer's adapter.
for net in 10.0.3 10.0.4 169.254; do
    grep -a -E "inet $net\." "$work/boot.log" || { echo "no $net address on an extra adapter"; exit 1; }
done
grep -a -E "^default via 10\.0\.2\.2 " "$work/boot.log" || { echo "the first adapter lost the default route"; exit 1; }
if grep -a -E "^default via 10\.0\.[34]\.2 " "$work/boot.log" | grep -v "metric 1000"; then
    echo "an extra adapter took the default route"
    exit 1
fi
