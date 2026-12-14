#!/usr/bin/env bash
# Daily backup of the Murekast database to a Borg repository (BorgBase, EU).
# Runs once and exits: Railway starts it on the backup service's cron schedule.
# Dump -> check the dump -> borg create -> borg prune -> borg compact -> delete the dump.
# Any failure exits non-zero with a "Backup failed" line; success ends with "Backup finished".
# Restore and setup: docs/backup.md.
set -Eeuo pipefail
umask 077

log() { echo "[$(date -u +%FT%TZ)] $*"; }

step="starting"
work_dir=""
finished=0

on_exit() {
  local rc=$?
  if [ -n "$work_dir" ]; then rm -rf "$work_dir"; fi
  if [ "$finished" -ne 1 ]; then
    [ "$rc" -eq 0 ] && rc=1
    log "Backup failed while ${step} (exit code ${rc})." >&2
  fi
  exit "$rc"
}
trap on_exit EXIT

# Settings. Secrets come only from the environment (Railway variables on the backup service).
missing=()
for name in DATABASE_URL BORG_REPO BORG_PASSPHRASE BORG_SSH_PRIVATE_KEY BORG_KNOWN_HOSTS; do
  if [ -z "${!name:-}" ]; then missing+=("$name"); fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  step="checking settings"
  log "Missing variable(s): ${missing[*]}. Set them on the backup service; see docs/backup.md." >&2
  exit 2
fi

work_dir="$(mktemp -d)"
dump_file="murekast.dump"

# A fresh container has no home to speak of: keep Borg's cache, keys and security
# data in the work folder, and never let Borg wait for an answer on the terminal.
export BORG_BASE_DIR="$work_dir/borg"
export BORG_RELOCATED_REPO_ACCESS_IS_OK=no
export BORG_UNKNOWN_UNENCRYPTED_REPO_ACCESS_IS_OK=no
export BORG_EXIT_CODES=legacy

step="writing the SSH key"
mkdir -p "$work_dir/ssh"
key_file="$work_dir/ssh/id"
known_hosts_file="$work_dir/ssh/known_hosts"
if [[ "$BORG_SSH_PRIVATE_KEY" == *'-----BEGIN'* ]]; then
  printf '%s\n' "$BORG_SSH_PRIVATE_KEY" > "$key_file"
else
  # Also accepted base64-encoded, for when a multi-line value is awkward to paste.
  printf '%s' "$BORG_SSH_PRIVATE_KEY" | base64 -d > "$key_file"
fi
chmod 600 "$key_file"
if ! ssh-keygen -y -P '' -f "$key_file" > /dev/null 2>&1; then
  log "BORG_SSH_PRIVATE_KEY is not a readable private key without a passphrase." >&2
  exit 2
fi
printf '%s\n' "$BORG_KNOWN_HOSTS" > "$known_hosts_file"
export BORG_RSH="ssh -i $key_file -o IdentitiesOnly=yes -o BatchMode=yes \
-o UserKnownHostsFile=$known_hosts_file -o StrictHostKeyChecking=yes \
-o ConnectTimeout=30 -o ServerAliveInterval=30 -o ServerAliveCountMax=6"

cd "$work_dir"

step="connecting to the database"
server_version="$(psql "$DATABASE_URL" -X -A -t -c 'show server_version' < /dev/null)"
log "pg_dump $(pg_dump --version | awk '{print $NF}'), server ${server_version}."

step="dumping the database"
log "Dumping the database..."
# Custom format without compression: Borg compresses, and can deduplicate unchanged
# rows and images from day to day.
pg_dump --format=custom --compress=0 --file="$dump_file" "$DATABASE_URL" < /dev/null

step="checking the dump"
test -s "$dump_file"
# pg_restore reads the whole table of contents; a cut-off file fails here.
pg_restore --list "$dump_file" > contents.txt
grep -q 'TABLE DATA public kysely_migration ' contents.txt
log "Dump complete: $(du -h "$dump_file" | cut -f1), $(grep -c 'TABLE DATA' contents.txt) tables with data."

step="creating the Borg archive"
log "Creating Borg archive..."
create_rc=0
borg create --stats --compression zstd,3 --lock-wait 600 \
  "::murekast-{utcnow:%Y-%m-%dT%H%M%SZ}" "$dump_file" < /dev/null || create_rc=$?
# Exit code 1 is a warning (e.g. a file changed while read); the archive is written.
if [ "$create_rc" -gt 1 ]; then
  exit "$create_rc"
fi

step="pruning old archives"
log "Pruning old archives..."
borg prune --list --lock-wait 600 --glob-archives 'murekast-*' \
  --keep-within=3d --keep-daily=7 --keep-weekly=4 --keep-monthly=6 < /dev/null

step="compacting the repository"
log "Compacting the repository..."
borg compact --lock-wait 600 < /dev/null

step="deleting the dump"
rm -f "$dump_file" contents.txt

finished=1
log "Backup finished (borg create exit code ${create_rc})."
