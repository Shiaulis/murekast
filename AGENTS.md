# AGENTS.md

Murekast, a small helpdesk web app. Part of the telbin.dev family. Shared rules for all telbin.dev repos live in [telbin-home](https://github.com/Shiaulis/telbin-home) (`AGENTS.md`, `docs/`), which is a private repo. If you cloned Murekast from GitHub you have no access to it and don't need it: the rules that matter are copied under "Shared rules" below, and everything else needed to work on this code is in this file and the README. This file holds what is specific to this repo and wins for work inside it.

## Status

Built in December 2026 for a pilot that ended before anyone used it. The deployment at `murekast.telbin.dev` is a demo for people the owner invites (README, "The demo"). Check with the owner what the app is for before starting a feature. Read [GLOSSARY.md](GLOSSARY.md) before proposing anything, and use its terms. Decisions are in [docs/adr/](docs/adr/).

- Hosting: Railway, EU region. Built for Railway only; if it ever moves, the fallback is zone.ee, planned then.
- Backups: a `backup` cron service from `backup/` (pg_dump 18 and BorgBackup to BorgBase, EU), set up by hand in Railway; [docs/backup.md](docs/backup.md). Not part of the app. The demo has no backups: its `backup` service and BorgBase repository were deleted on 14 December 2026.
- Replying by email is built and was tried on the live site; it is off in the demo. README's "Replying by email" has the steps to turn it on.
- Stack ([ADR 0002](docs/adr/0002-stack-for-the-pilot.md)): TypeScript on Node 24, Hono with server-rendered JSX, Railway Postgres through Kysely and `pg`, Zod, Vitest. Images in Postgres, no volume. Email (Lettermint HTTP API), translations, sign-in and sessions are written by hand. Any other dependency needs the owner's approval.
- Tests drive the app through `app.request()` with a real Postgres; only the email sender and the clock are faked. No browser.
- Steps for the owner to do by hand: give a direct link to every page they have to open (the exact Railway service tab, the BorgBase page, the docs section), not only its name or a menu path.
- Keep this file short. Update it when decisions are made.

## Commands

Node 24 and a local Postgres (Postgres.app or Homebrew). Details, settings and the layout are in [README.md](README.md).

```sh
npm install
npm run typecheck
TEST_DATABASE_URL=postgres://localhost:5432/murekast_test npm test   # after: createdb murekast_test
npm run dev          # build and run with .env
gh run list --repo Shiaulis/murekast --commit <sha>              # CI for a commit
```

Run the type-check and the tests before every push. Each parallel worker uses its own test database; the tests empty it.

## Layout and patterns

One folder per area in `src/` (`routes.tsx`, `text.ts`, its tables), mounted with one line in `src/app.tsx`. Copy `src/home/` and `test/home.test.ts`; README's "Adding to it" has the rules. In short:

- Tests start with `startApp()` from `test/support/app.ts` and act through its `browser()`, `outbox` and `clock`. They never touch the database or call internal functions.
- Email only through `deps.mailer.send()` (it sets Reply-To), time only through `deps.clock.now()`, settings only from `deps.settings`.
- Text in both languages with `defineText()` in the area's own `text.ts`.
- Staff pages take `requireStaff(deps)` or `requireOperator(deps)` from `src/accounts/guard.tsx` and read `c.var.account`. Tests get a signed-in operator or handler from `test/support/staff.ts`.
- One new timestamp-named migration per ticket in `src/migrations/`; never edit one that is on `main`.
- Styles in the area's own file in `public/styles/`.
- `src/protection.ts` sets the security headers and refuses a post that is not from the app's own page (`Origin` equal to `BASE_URL`). A new inline script goes into its `script-src` by hash; a webhook goes into the exceptions in `src/app.tsx`; a test posting with `app.app.request()` adds `headers: fromOwnPage(app)`.
- Every staff page shows the staff menu from `src/layout/staff-menu.tsx` in its header; a new staff page that people should reach gets a link there. The home page links to the request form and to sign-in.
- The triage list grows by sections (`src/triage/sections.ts`), the staff request view by parts in its actions, conversation and attachments lists (`src/request-view/`): a file and one line each. Who may open a request is `mayOpenRequest()` in `src/requests/lifecycle.ts`; days waited is `daysWaited()`. Assigning and correcting topic and priority are in `src/requests/assign.ts`; every status change writes a row with `recordStatusChange()` (`src/requests/status-changes.ts`). Notes and the status picker are in `src/requests/work.ts` (`addNote()`, `changeStatus()`, `moveStatus()`); unassigning, by hand and on deactivation, is in `src/requests/unassign.ts` (`unassign()`, `unassignRequestsOf()`, `unassignedMark()`), and the operators' emails about it in `src/unassign/unassigned-email.tsx`; every email to a requester ends with `OpenYourRequest` from `src/requester-email/`, except "Confirm your request", which keeps its own Confirm button. Replying by email is in `src/reply-by-email/`, off unless `REPLY_EMAIL_DOMAIN` and `LETTERMINT_WEBHOOK_SECRET` are set: a reply address only through `replyToFor()`, the rules for a received email in `receive.ts`, Lettermint's webhook in `src/lettermint-inbound.ts`; tests post emails with `test/support/inbound.ts`. Messages are in `src/requests/messages.ts` (`mayWriteMessage()`, `writeStaffMessage()`, `writeRequesterMessage()`, `messagesOf()`); the staff form and both emails are in `src/messages/`, the requester's box in `src/request-page/messages.tsx`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues for Shiaulis/murekast, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created when needed. See `docs/agents/domain.md`.

## Shared rules

Copied from [telbin-home](https://github.com/Shiaulis/telbin-home) `AGENTS.md`, where they are kept; that repo is private. Change them there and in every repo's copy together. One rule of the original is left out of this public copy.

- **Linear history.** Push straight to `main`, no PRs: `git pull --rebase`, run the checks, then push. If the push is rejected, pull --rebase again, re-run the checks and push again. Never force-push `main`, and never merge `main` into a branch. PRs that still come in (Dependabot) are squash-merged.
- **Agents work as `telbin-bot`.** Author each commit as `telbin-bot <361091189+telbin-bot@users.noreply.github.com>` (`git -c user.name=telbin-bot -c user.email=361091189+telbin-bot@users.noreply.github.com commit ...`), never by changing the git config. Push and comment on GitHub with the `telbin-bot` login where the session has it.
- The owner is an iOS developer first. On every web change, say briefly why it is needed and what practical difference it makes.
- No new third-party dependencies, services, CDNs, remote fonts or trackers without the owner's approval.
- Keep changes scoped to the task. No drive-by refactoring.
- Never commit secrets or personal data (SSH keys, hostnames from secrets, API keys, Apple ID, private emails, phone numbers), and never real requests or member data.
- Never create or push tags.
