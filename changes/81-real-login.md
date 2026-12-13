Type: enhancement

Summary: The zone app now has a real admin login. The first start makes a
password and writes it once in the log; the first sign-in must set a new
one. Only hashes are stored, in `/config/auth.json`, and sessions last 30
days and survive a restart. Every `/api` call except `/api/health` and the
login calls needs a session. The WebGUI signs in against the zone app,
forces the password change, and has change-password and sign-out in
Settings. The mock login stays only for the README screenshot build, where
the zone app does not answer. `PLAYERD_RESET_PASSWORD` still prints a new
password; `PLAYERD_ADMIN_PASSWORD` sets the first one for automated tests.

Breaking: no. Existing installs get a generated password on the next
start, because `/config/auth.json` does not exist yet.
