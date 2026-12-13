Type: documentation

Summary: Record the 2026-12-13 decisions in AGENTS.md "## Project": zones
live in the GUI and not in `docker-compose.yml`, the stack starts a pool of
four empty slots, adding a zone needs only the admin session, a combined
zone has its own address `/g/<slug>`, and the login stores only hashes in
`/config/auth.json`. Fix the README zone-address text and the stale
"declares zones, IPs and speakers in one YAML" line in the VM guide.

Breaking: no. The owner merges this pull request, which is the owner's
approval for the `## Project` section.
