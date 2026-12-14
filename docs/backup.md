# Database backup

Railway's Hobby plan has no backup schedules for Postgres; they come with the Pro plan. So the database is backed up once a day with **BorgBackup** to a **BorgBase** repository in the EU.

**Not set up on the demo.** It ran on the first deployment until 13 December 2026; the `backup` service and its BorgBase repository were deleted on 14 December 2026, when the deployment became a demo. This page describes the setup for a deployment in use, and everything under "Setting it up" has to be done again from step 1.


- **What is backed up:** the whole Murekast database, images included (they are stored in it, [ADR 0002](adr/0002-stack-for-the-pilot.md)). Nothing else holds data: the app service has no volume.
- **How:** a second Railway service, `backup`, in the `murekast` project, built from [backup/](../backup/) (a Dockerfile with `pg_dump` 18 and `borg`, and [backup/backup.sh](../backup/backup.sh)). Railway starts it on a cron schedule; it runs once and exits.
- **Each run:** `pg_dump` over Railway's private network (custom format, uncompressed so Borg can compress it and skip what hasn't changed since yesterday), a check that the dump is complete (`pg_restore --list` reads it to the end and finds the tables), `borg create`, `borg prune` (keep everything from the last 3 days, then 7 daily, 4 weekly, 6 monthly), `borg compact`, and the dump is deleted.
- **When:** `30 23 * * *`. Railway's cron runs in UTC, so this is 01:30 in Tallinn in winter and 02:30 in summer.
- **Encryption:** Borg encrypts on Railway before anything leaves (`repokey-blake2`). BorgBase only ever sees encrypted data. Without the passphrase and the repository key nobody can read the backups, the owner included.
- **Keys:** Railway holds an **append-only** SSH key: it can add backups but cannot really delete them, so someone who takes over the Railway account cannot wipe the history. A separate **full-access** key for restoring and cleaning up stays with the owner, in a password manager.
- **Failure:** any failed step ends the run with a non-zero exit, so Railway marks the cron run as failed, and with a line `Backup failed while <step>`. A run that worked ends with `Backup finished`.

## Variables on the `backup` service

Only on the `backup` service, never in git. The script refuses to start, and names what is missing, if one is empty.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (the private network address, as on the app) |
| `BORG_REPO` | The repository's SSH address from BorgBase, `ssh://<id>@<id>.repo.borgbase.com/./repo` |
| `BORG_PASSPHRASE` | The repository passphrase. Secret |
| `BORG_SSH_PRIVATE_KEY` | The **append-only** private key, pasted whole (the `-----BEGIN OPENSSH PRIVATE KEY-----` block), or base64 of it in one line. Secret |
| `BORG_KNOWN_HOSTS` | BorgBase's host key line, so the service talks only to the real BorgBase (step 4 below) |

## Setting it up (the owner, once)

Done on 13 December 2026: the repository, the keys and the `backup` service exist, and the first run worked. The steps stay here for setting it up again. Do them in order.

The owner keeps the secrets in one entry, "Murekast backup", in a password manager: the restore key's passphrase in its password field, everything else as labelled text in its notes. It has no attachments, so key files are pasted as text (`pbcopy < file`).

Passphrases: make each with `openssl rand -base64 24 | tr -d '\n' | pbcopy` and save it in the entry before using it. Without the `tr`, the clipboard ends with a line break, which a terminal prompt takes as Enter, and the passphrase that gets set is not the one saved.

**1. Two SSH keys, on your Mac.** One for Railway, one for you.

```sh
mkdir -p ~/murekast-backup-setup && cd ~/murekast-backup-setup
ssh-keygen -t ed25519 -N '' -C murekast-railway-append -f murekast-railway-append
ssh-keygen -t ed25519 -C murekast-restore -f murekast-restore    # give this one a passphrase
```

The Railway key has no passphrase (a cron job can't type one); that is why it is only append-only.

**2. BorgBase repository.** In BorgBase: *Account → SSH Keys*, add both `.pub` files. Then *Repositories → New repository*:

- Name `murekast`, region **EU**.
- *Full access keys*: `murekast-restore`. *Append-only keys*: `murekast-railway-append`.
- Turn on the alert for "no new backup in 2 days", sent to your email. It is the only warning that comes even when the job does not run at all.
- If the repository settings offer server-side compaction for append-only repositories, turn it on (see "Every few months" below).

Copy the repository's SSH address (`ssh://<id>@<id>.repo.borgbase.com/./repo`).

**3. Initialise it, encrypted.** On your Mac (`brew install borgbackup` if `borg` is missing). Make the repository passphrase and save it first.

```sh
export BORG_REPO='ssh://<id>@<id>.repo.borgbase.com/./repo'
export BORG_RSH='ssh -i ~/murekast-backup-setup/murekast-restore -o IdentitiesOnly=yes'
borg init --encryption=repokey-blake2          # asks for the passphrase twice
borg key export :: murekast-borg-key.txt       # the repository key, for the password manager entry
```

**4. BorgBase's host key.**

```sh
ssh-keyscan -t ed25519 <id>.repo.borgbase.com 2>/dev/null | grep -v '^#' > borgbase-known-hosts
ssh-keygen -lf borgbase-known-hosts
```

Compare the fingerprint with the one BorgBase shows for the repository: on [Repositories](https://www.borgbase.com/repositories), the fingerprint icon next to it. BorgBase's docs don't list the fingerprints. If it matches, the one line in `borgbase-known-hosts` (`<id>.repo.borgbase.com ssh-ed25519 AAAA...`) is the value of `BORG_KNOWN_HOSTS`. The `grep` drops the comment line `ssh-keyscan` writes first; with that line in the value, Borg finds no host key and the run fails with "Host key verification failed".

**5. The password manager entry.** "Murekast backup" holds:

- `BORG_REPO` (the address),
- the repository passphrase,
- `murekast-borg-key.txt` (pasted as text) — with the passphrase it opens the backups even if BorgBase loses the key stored in the repository,
- the restore key `murekast-restore` (pasted as text) and its passphrase,
- the Railway key `murekast-railway-append` (pasted as text; it can also be replaced by making a new one),
- the `BORG_KNOWN_HOSTS` line.

Delete `~/murekast-backup-setup` only after step 7: steps 6 and 7 still need the append-only key, the host line and `borg list`.

**6. The `backup` service on Railway.** In the `murekast` project (production):

Make it empty first and connect the repository last. A service made with *GitHub Repo* deploys at once from the repository root, which would build a second copy of the app.

1. *+ New → Empty Service*. Rename it `backup`.
2. *Variables*: add the five variables above.
3. *Settings*:
   - *Root Directory* `/backup`, *Watch Paths* `/backup/**` (so a change to the app does not rebuild the backup; the app has no watch paths and still redeploys on every push, as now).
   - *Build:* Dockerfile (found in `/backup` on its own).
   - *Deploy:* *Cron Schedule* `30 23 * * *`; *Restart Policy* `Never` (a failed backup should show as failed, not loop); *Region* EU West (Amsterdam), one replica.
   - *Networking:* no public domain.
4. *Settings → Source → Connect Repo*: `Shiaulis/murekast`, branch `main`. Check that the build log says it uses the Dockerfile; if it shows `npm`, the root directory is not set: stop the deployment and fix it.

Button and field names in Railway and BorgBase were written from their docs and may read slightly differently.

The service is created by hand on purpose and is not in [.railway/railway.ts](../.railway/railway.ts) yet; see "Later: into railway.ts" below. `railway config apply` leaves it alone: a named partial only deletes resources it owns, and a service made in the dashboard is owned by none.

**7. See that a run worked.** Run it once without waiting for the night: on the `backup` service, the cron's *Run now* (or redeploy). Then:

- The run is green in Railway, and its log ends with `Backup finished (borg create exit code 0).`
- On your Mac (with `BORG_REPO` and `BORG_RSH` from step 3): `borg list` shows `murekast-<date>T<time>Z`.
- BorgBase shows the repository's last update.

After that, check the next morning that the scheduled run is green too.

**8. One restore drill.** Follow "Restore" below into a local or scratch Postgres, not production, and check that the tables and the number of requests are there.

## Every few months

- **Free the space.** Because Railway's key is append-only, `borg prune` and `borg compact` only mark old archives as deleted: `borg list` shows the agreed set, but the space stays used, and a mistaken or malicious delete could still be undone. In the end-to-end test of this setup, 5.1 MB stayed on the server until a `compact` with the full-access key brought it to 0.2 MB. With a small database this grows slowly. Unless BorgBase compacts it on its side, every few months run, with the restore key (step 3's variables):

  ```sh
  borg list            # check the archives look right first
  borg compact
  ```

- **Postgres upgrades.** `pg_dump` refuses to dump a newer server. Each run logs both versions (`pg_dump 18.x, server 18.x`). If Railway's Postgres moves to a new major version, change `PG_MAJOR` in [backup/Dockerfile](../backup/Dockerfile).

## Restore

You need the "Murekast backup" entry in the password manager, a Mac with `borg` and Postgres 18's tools (`brew install borgbackup postgresql@18`; Postgres 17's `pg_restore` cannot read a dump made by 18), and the Railway dashboard.

**1. Find and fetch the latest dump.**

```sh
mkdir -p ~/murekast-restore && cd ~/murekast-restore
pbpaste > murekast-restore                     # after copying the restore key's text from the password manager entry
chmod 600 murekast-restore
printf '%s\n' '<the BORG_KNOWN_HOSTS line>' > known_hosts
export BORG_REPO='ssh://<id>@<id>.repo.borgbase.com/./repo'
export BORG_RSH="ssh -i $PWD/murekast-restore -o IdentitiesOnly=yes -o UserKnownHostsFile=$PWD/known_hosts"
export PATH="$(brew --prefix postgresql@18)/bin:$PATH"

borg list                                      # all archives, oldest first; asks for the passphrase
latest=$(borg list --short --last 1 --glob-archives 'murekast-*')
borg extract "::$latest" murekast.dump         # or pick an older archive by name
pg_restore --list murekast.dump > /dev/null && echo "dump readable"
```

**2. A fresh Postgres on Railway.** In the `murekast` project: *+ New → Database → PostgreSQL*, region EU West. Leave the old one alone until the restore is checked: it may still hold something newer. Copy the new database's `DATABASE_PUBLIC_URL` from its *Variables*. That one works from your Mac; services use the private `DATABASE_URL`.

**3. Load the dump.**

```sh
pg_restore --no-owner --no-acl --exit-on-error --dbname='<DATABASE_PUBLIC_URL of the new database>' murekast.dump
psql '<DATABASE_PUBLIC_URL of the new database>' -c 'select count(*) from requests' -c 'select name from kysely_migration order by name desc limit 1'
```

The number of requests and the latest migration should be what you expect.

**4. Point the app at it.** On the `murekast` service, set `DATABASE_URL` to `${{<new database service name>.DATABASE_URL}}`, and the same on the `backup` service. Railway redeploys the app; it runs any newer migrations on start, and only serves once `/healthz` answers. Open `https://murekast.example.com`, sign in, and open a request with an image.

**5. Clean up.** Delete `~/murekast-restore` (the dump holds requesters' personal data). When the new database has been fine for a while, remove the old Postgres service.

For a drill, do steps 1 to 3 into a temporary Railway Postgres, skip step 4, and delete that database and `~/murekast-restore` afterwards. (A local Postgres works too if it is version 18; the Mac's Postgres.app or Homebrew server may be older.)

## Later: into railway.ts

The service's settings would normally live in [.railway/railway.ts](../.railway/railway.ts). It is left out for now because that change could not be checked with `railway config plan` while the repository and the secrets don't exist, and an `apply` before setup would create a `backup` service that fails every night. Once the service runs, to move it in, add this inside `defineRailway` and `backup` to `resources` (it type-checks against Railway's SDK):

```ts
const backup = service("backup", {
  source: github("Shiaulis/murekast", { branch: "main", checkSuites: false, rootDirectory: "/backup" }),
  build: { builder: "DOCKERFILE", watchPatterns: ["/backup/**"] },
  deploy: { cronSchedule: "30 23 * * *", restartPolicyType: "NEVER" },
  replicas: { "europe-west4-drams3a": 1 },
});
```

Then `railway config plan` and read it: it must show the existing `backup` service taken over with no other change, and nothing removed. Variables stay in Railway (`variables: { managed: false }`).
