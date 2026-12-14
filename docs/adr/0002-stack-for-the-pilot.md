# Stack for the pilot

Decided with the owner on 12 December 2026. The pilot is built for Railway only: portability to another host is not a constraint now. If Murekast ever moves, the fallback is zone.ee (Node LTS under PM2, managed MariaDB), not Hostinger, and the move is planned then.

The app is TypeScript on Node 24: **Hono** with `@hono/node-server` for pages and form posts, server-rendered with Hono's built-in JSX. The database is **Railway Postgres**, reached through **Kysely** (typed SQL and migrations) and the `pg` driver. Form input is checked with **Zod**, tests run on **Vitest**. Dev-only: `typescript`, `@types/node`, `@types/pg`. Nothing else is added without the owner's approval.

Added 13 December 2026, approved by the owner: `railway` (dev-only), Railway's SDK. `.railway/railway.ts` imports it, and `railway config plan` and `apply` need it; the app itself doesn't use it.

Added 12 December 2026, approved by the owner: **BorgBackup** in the backup image and **BorgBase** (EU) as the backup store, because Railway's Hobby plan has no backup schedules. Not npm packages and not used by the app; see [docs/backup.md](../backup.md).

| Dependency | For | Why not by hand | Weekly npm downloads (12 Dec 2026) |
| --- | --- | --- | --- |
| `hono`, `@hono/node-server` | Routing, HTML pages, form posts, cookies | `app.request()` runs a request through the app in memory, which is the agreed test seam; JSX escapes user text | ~124M, ~114M |
| `kysely` | Typed SQL, migrations | Type-checked queries and a migration runner, without an ORM's model | ~33M |
| `pg` | Postgres driver | Can't be done by hand | ~115M |
| `zod` | Checking the request form and other posts | Clear per-field errors (user stories 8 and 9) | ~477M |
| `vitest` | Test runner | Runs TypeScript and JSX tests with no extra setup | ~206M |

Done by hand, with no dependency: emails through Lettermint's HTTP API (one `fetch` call), HTML email templates (the same JSX), Estonian and English text (a typed dictionary), sign-in links and sessions (`node:crypto`, only token hashes stored), image type checks (the first bytes of PNG, JPG and HEIC), the spam checks.

Images are stored in Postgres as a binary column. At up to 10 MB each and about 100 requests a month this is small, it keeps one backup for everything, and it keeps the app service free of a volume.

Tests use a real Postgres, as agreed: Postgres.app on the Mac, a Postgres service container in GitHub Actions.

## Why Postgres and no volume

On Railway a service with a volume goes down briefly on every redeploy and can't run replicas. SQLite on a volume would take the form offline on each push. Railway Postgres is its own service, so the app deploys without downtime.

Corrected 13 December 2026: this said Postgres gets Railway's managed backups with point-in-time recovery. On the Hobby plan, which the pilot runs on, Railway has no backup schedules; they need Pro. The database is backed up daily with BorgBackup to BorgBase (EU) by a separate `backup` cron service, approved by the owner on 12 December 2026. See [docs/backup.md](../backup.md).

## Checked at this point

- Railway Hobby plan: $5 a month, including $5 of usage. Check railway.com/pricing again at setup; a 2026 price rise was reported by a third party and not confirmed.
- Railway EU region: the exact region name was not confirmed; read it in the dashboard when creating the project.
- Lettermint free Developer plan: 300 emails a month, the daily cap of 10 was removed. What happens above 300 was not found; check at setup.

## Considered Options

- **Astro in server mode.** Already used for the websites, but its pages can only be tested through a running server, which goes against the in-memory test seam.
- **SQLite on a Railway volume.** Simplest locally and easy to move, but brings deploy downtime on Railway and needs its own backup care elsewhere.
- **Drizzle ORM.** Widely used, but 1.0 is still a release candidate with breaking changes between candidates. Kysely is settled.
- **Better Auth for sign-in.** Well maintained, with passkeys and two-factor ready, but it brings its own tables and model. A one-time link and 30-day sessions are small enough to own, behind a sign-in interface, so passkeys can be added later.
- **The `lettermint` SDK.** Small and official, but the send call is one HTTP request.
- **Paraglide JS for translations.** Good, but two languages in a small app don't need a compiler step.
- **Railway Buckets or a volume for images.** A volume brings deploy downtime; a Bucket adds an S3 SDK and a sub-processor (Tigris). Revisit if images grow large.
- **Playwright.** A real browser, which the test approach rules out.
