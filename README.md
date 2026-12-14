# Murekast

A small helpdesk for one organisation. People send a request through a web form, an operator routes it to a handler, and the handler works on it and writes back. Requesters need no account; staff sign in with a link sent to their email. In Estonian and English.

**Demo:** [murekast.telbin.dev](https://murekast.telbin.dev). Anyone can send a request through its form; the staff side is by invitation, so it is shown here.

| The operator's triage list | The board |
| --- | --- |
| ![The triage list: new requests with topic, priority and days waited, and requests not yet confirmed](docs/screenshots/triage.png) | ![The board: assigned requests in four columns, To do, In progress, Waiting and Done](docs/screenshots/board.png) |

| A request, as staff see it | The same request, as its requester sees it on a phone |
| --- | --- |
| ![The staff request view: messages the requester also sees, and internal notes only staff see](docs/screenshots/conversation.png) | ![The requester's page: the request, its status and the messages, with a box to write back](docs/screenshots/request-page.png) |

Every name and request in the screenshots is made up.

What is in it:

- **For the requester:** a form with one optional image, a confirmation email, and a page of their own, reached by a secret link, with the status and the messages.
- **For staff:** a triage list, assigning, a board by status, messages to the requester and internal notes kept apart, a history of every status change, and accounts with two roles.
- **Email:** every step that concerns someone sends them an email; a requester or a handler can also answer by replying to it (off unless set up).
- **Against misuse:** a hidden field, a time check and a rate check on the form, a daily cap on confirmation emails, sign-in tokens stored only as hashes.
- **How it is made:** TypeScript on Node 24, pages rendered on the server with Hono's JSX, Postgres through Kysely. Five runtime dependencies, no client-side framework, one small script. More than 400 tests drive the app the way a browser would, against a real Postgres.

It was built in December 2026 for a pilot that ended before anyone used it. It works and is tested, and comes with no support; see [LICENSE](LICENSE).

It is published to be read and reused, not as a community project: pull requests are not taken. A bug report as a GitHub issue is welcome, with no promise of an answer. A security problem is reported privately: see [SECURITY.md](SECURITY.md).

The terms are in [GLOSSARY.md](GLOSSARY.md), the decisions in [docs/adr/](docs/adr/).

## Run locally

You need Node 24 and a local Postgres (Postgres.app or Homebrew).

```sh
npm install
createdb murekast_dev
cp .env.example .env      # then edit it
npm run dev               # builds, runs migrations, serves http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm install` | Installs dependencies |
| `npm run typecheck` | Type-checks the app and the tests |
| `npm test` | Runs the tests against `TEST_DATABASE_URL` |
| `npm run dev` | Builds and runs the app with the variables in `.env` |
| `npm run build` | Compiles `src/` to `dist/` |
| `npm start` | Runs the built app (`node dist/server.js`) with the variables already in the environment |
| `npm run setup -- ...` | Creates an operator in the built app's database (see [The first operator](#the-first-operator)) |

Node can't run the JSX pages directly, so the app is always built first. Migrations run every time the app starts.

### Settings

Everything that differs between deployments comes from environment variables ([src/settings.ts](src/settings.ts), examples in [.env.example](.env.example)).

| Variable | Needed | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | yes | The Postgres database |
| `ORGANISATION_NAME` | yes | Shown on every page |
| `OPERATOR_EMAIL` | yes | Reply-To of every email |
| `BASE_URL` | yes | Where the app is reached; used for links in emails |
| `PORT` | no | Defaults to 3000 |
| `LANGUAGES` | no | Languages offered, the default first. Defaults to `et,en` |
| `TOPICS` | no | JSON list of topics, each `{"key": "...", "name": {"et": "...", "en": "..."}}`. Defaults to the five in [src/settings.ts](src/settings.ts) |
| `ALLOWED_EMAIL_DOMAINS` | no | Comma-separated. When set, the request form accepts only these domains |
| `CONFIRMATION_EMAILS_PER_DAY` | no | The daily cap on "Confirm your request" emails, counted by the day in Tallinn. Further requests that day wait in Unconfirmed with no email, and the operators get one warning. Defaults to 50 |
| `LETTERMINT_API_TOKEN` | to send email | Lettermint project API token. Unset: emails are only written to the log, with the links in them (sign-in, "Confirm your request") so they can be opened; for local development only, since a sign-in link in a log is a secret. On Railway the app refuses to start without it |
| `EMAIL_FROM` | with the token | Sender, for example `Murekast <murekast@example.com>`. Its domain must be verified in Lettermint |
| `LETTERMINT_BASE_URL` | no | Defaults to `https://api.lettermint.co/v1` |
| `REPLY_EMAIL_DOMAIN` | to reply by email | The domain Lettermint receives replies on, for example `reply.murekast.example.com`. Set it together with `LETTERMINT_WEBHOOK_SECRET`, or neither: unset, replying by email is off (see [Replying by email](#replying-by-email)) |
| `LETTERMINT_WEBHOOK_SECRET` | with the domain | The signing secret of the inbound webhook (`whsec_...`), from Lettermint's dashboard. Secret |

### The first operator

There is no sign-up: operators and handlers sign in at `/sign-in` with a one-time link sent to their email, and an operator creates the other accounts at `/staff/accounts`. The first operator is created with the setup command, run once against the deployment:

```sh
npm run build             # locally; a deployment is already built
npm run setup -- --email olev@example.com --name "Olev Operaator" --language et
```

- It reads the same environment variables as the app (`DATABASE_URL` and the settings above; locally also `.env`), so on the host it is run where the app's variables are set.
- `--language` is optional and defaults to the first language in `LANGUAGES`.
- It brings the database up to date first, so it works before the app has ever started.
- It refuses an email that already has an account. It can be run again with another email, which is also the way back in if every operator is locked out.
- The app refuses to deactivate or demote the last active operator, so that should not happen.

It is not a page: only someone who can run commands against the deployment can use it.

## Tests

Tests need their own database. Create it once and name it in `TEST_DATABASE_URL`, either in `.env` or on the command line (the command line wins):

```sh
createdb murekast_test
TEST_DATABASE_URL=postgres://localhost:5432/murekast_test npm test
```

With Homebrew, `createdb` is in `/opt/homebrew/opt/postgresql@17/bin`.

- The name must contain `test`, and the tests never fall back to `DATABASE_URL`: they empty the database they are given.
- Each run starts by dropping everything in that database and running all migrations.
- **Each test starts from a clean database.** Every table is emptied before every test, automatically. Because all test files share the one database, Vitest runs them one after another (`fileParallelism: false` in [vitest.config.ts](vitest.config.ts)). To run several suites at once, give each its own database.
- Tests act like a browser through `app.request()`. Only the email sender and the clock are faked:

```ts
import { expect, test } from 'vitest';
import { startApp } from './support/app.js';

test('a requester ...', async () => {
  const { browser, outbox, clock } = startApp();
  const requester = browser();                 // keeps cookies, follows redirects

  await requester.post('/some-form', { name: 'Mari Maasikas' });
  clock.advance({ minutes: 16 });
  const email = outbox.last();                 // to, subject, replyTo, language, html, plainText (what goes out as text), text, links
  const page = await requester.get(email.links[0]!);

  expect(await page.text()).toContain('...');
});
```

An operator or a handler in a test comes from [test/support/staff.ts](test/support/staff.ts). The first operator is made the way the setup command makes one; a handler is created by an operator on the account management page; everyone signs in through the real sign-in page and the outbox:

```ts
import { signedInHandler, signedInOperator } from './support/staff.js';

const app = startApp();
const operator = await signedInOperator(app);                              // a browser
const handler = await signedInHandler(app, { email: 'hele@example.com', language: 'en' });
await operator.get('/staff');
```

`createOperator(app)`, `createHandler(app)` and `signIn(app, browser, email)` are the separate steps. `createHandler` works in the browser of the first `signedInOperator` of the test, or, if there is none yet, signs in a helper operator of its own (`helper.operator@example.com`). Creating an account sends no email. `deactivate(email)` deactivates an account the helpers created, on its account page.

A request comes from [test/support/requests.ts](test/support/requests.ts): `sendRequest(app, { priority: 'urgent' })` sends the form and returns the confirmation link; `sendConfirmedRequest(app)` also opens it, so the request is New. [test/support/assign.ts](test/support/assign.ts) assigns one through the request view's form: `sendAssignedRequest(app, operator, 'Hele Handler')` returns the address of a To do request, and `assignRequest(operator, path, 'Hele Handler')` assigns an existing one. `board(browser)` and `boardCards(browser, 'todo')` in [test/support/board.ts](test/support/board.ts) read the board as that person sees it.

The test browser sends forms as `multipart/form-data` with a `Content-Length`, as a browser does. A `File` value is sent as a file; [test/support/images.ts](test/support/images.ts) makes tiny made-up PNG, JPG and HEIC files (`png()`, `jpeg('photo.jpg', { size: 10 * mb })`, `heic()`), never real photos: `sendRequest(app, { image: png() })`.

`startApp({ settings: { ... } })` changes settings for one test. Three files call code directly: [test/skeleton.test.tsx](test/skeleton.test.tsx), to check the skeleton itself; [test/sign-in.test.ts](test/sign-in.test.ts), which adds two pages of its own to check the guards and checks what the setup step refuses; and [test/lettermint.test.ts](test/lettermint.test.ts), which checks the real Lettermint sender that the tests' app replaces with the fake outbox.

### CI

GitHub Actions runs the type-check, the tests (against a Postgres service container) and the build on every push to `main`, on Node 24. To check a commit:

```sh
gh run list --repo Shiaulis/murekast --commit <sha>
gh run watch <run-id> --exit-status
```

## Layout

```
src/
  server.ts          starts the app: settings, database, migrations, listen
  app.tsx            createApp(): mounts one routes module per area
  settings.ts        settings of the deployment, from environment variables
  clock.ts           the only source of "now"
  email.ts           the only way to send email; sets Reply-To
  lettermint.ts      the real email sender, chosen from environment variables
  lettermint-inbound.ts  Lettermint's inbound webhook: its signature and its payload
  i18n.ts            languages, defineText(), the language of a page
  protection.ts      the headers of every answer, and the check that a form comes from the app's own page
  db/                database connection and migrateToLatest()
  migrations/        one timestamp-named file per ticket
  layout/            the shared page frame and /app.css
  home/              an area: routes.tsx and text.ts
  accounts/          accounts, sessions and the guard for staff pages
  account-management/  /staff/accounts: operators create accounts, change email and role, deactivate
  profile/           /staff/profile: own name and language, sign out on all other devices
  sign-in/           the sign-in pages; one file per sign-in method
  requests/          the request lifecycle (statuses, who may open what, assigning, the status history), days waited
  assignment/        assigning a request and correcting its topic and priority, and the email to the handler
  board/             the board, `/board`: assigned requests grouped by status
  triage/            the operator's triage list, one file per section, and the new-request email
  unconfirmed/       the Unconfirmed section, confirming by hand and deleting a request
  request-view/      the staff request view, `/requests/<id>`, one file per part
  notes/             adding a note, and the notes in the request view's conversation
  messages/          a staff message to the requester, the messages in the request view's conversation, both message emails
  status-change/     the status picker, the status history and the Done email
  unassign/          the Unassign button, the Unassigned mark, and the operators' emails about it
  requester-email/   the "Open your request" button and "use the button" line every requester email ends with
  request-images/    the requester's image: its type check, its table, `/requests/<id>/image`
  reply-by-email/    replying by email: reply addresses, the webhook, the clean-up, unposted emails
  setup.ts           the setup command: creates an operator
  health/            /healthz
public/styles/       plain CSS, one file per area, joined into /app.css
test/
  support/           startApp(), the fake clock, the outbox, the test browser
  *.test.ts          tests, through pages
```

### Adding to it

Each area (the request form, the board, ...) has its own folder in `src/`, so tickets built in parallel rarely touch the same lines.

- **Pages.** `src/<area>/routes.tsx` exports `<area>Routes(deps)`, like [src/home/routes.tsx](src/home/routes.tsx). Add one line to `src/app.tsx` to mount it. `deps` holds the database, settings, clock and mailer. Wrap pages in `<Layout c={c} title=...>`.
- **Text.** `src/<area>/text.ts` holds the area's Estonian and English text with `defineText()`. A key missing in either language fails `npm run typecheck`.
- **Language.** Estonian by default, English on request. Every page, public or staff, reads `c.var.lang`. It is chosen in this order: `?lang=en` in the address (remembered in a `lang` cookie), the cookie, then the first language in `LANGUAGES`. A page that knows better (the language a request was sent in, an account's language) calls `c.set('lang', ...)`.
- **Staff pages.** A page for operators and handlers takes `requireStaff(deps)` from [src/accounts/guard.tsx](src/accounts/guard.tsx); a page for operators only takes `requireOperator(deps)`. Anyone without a session is sent to `/sign-in`, and a handler gets a 403 from an operator-only page. The page they asked for is remembered in a short-lived cookie in that browser ([src/accounts/return-to.ts](src/accounts/return-to.ts)), and sign-in returns there if the link is opened in the same browser; otherwise it lands on `/staff`. Inside, `c.var.account` is who is signed in (`id`, `role`, `displayName`, `language`, `email`) and `c.var.lang` is their language, set on their profile; staff pages show no language links:

  ```tsx
  const routes = new Hono<StaffEnv>();
  routes.get('/board', requireStaff(deps), (c) => c.html(<Layout c={c} title="...">{c.var.account.displayName}</Layout>));
  ```

  Give the guard to each route or to a path of your own (`routes.use('/board/*', requireStaff(deps))`), never to `routes.use()` with no path: areas are mounted at `/`, so that would guard every page mounted after yours. Sign-out is a form that posts to `/sign-out`. `endAllSessions(db, accountId)` in [src/accounts/sessions.ts](src/accounts/sessions.ts) signs an account out everywhere.
- **Deactivation.** `deactivateAccount(db, id, { at, by })` in [src/accounts/accounts.ts](src/accounts/accounts.ts) is the one place an account is deactivated. In one transaction it ends the account's sessions and unassigns each request it holds that is not Done (`unassignRequestsOf()`), and returns them so the route can email the other operators; its Done requests keep it as their handler. Anything else that must happen when someone leaves is added there.
- **Sign-in methods.** Accounts hold nothing about how someone signs in. A method ([src/sign-in/method.ts](src/sign-in/method.ts)) has its own pages and tables and ends by calling `signIn(c, accountId)`; the one-time email link is the only one.
- **Tables.** Add a migration in `src/migrations/` ([rules](src/migrations/README.md)), and describe the table for Kysely in the area's own file by extending the `Database` interface ([src/db/database.ts](src/db/database.ts) shows how).
- **Email.** `deps.mailer.send({ to, subject, language, body })`. Reply-To is the operator address. The one exception is `replyTo`, which only `replyToFor()` in [src/reply-by-email/reply-address.ts](src/reply-by-email/reply-address.ts) makes, and only while replying by email is on: see [Replying by email](#replying-by-email).
- **Time.** `deps.clock.now()`, never `new Date()`.
- **Styles.** Add `public/styles/<area>.css`. No CDN, no remote fonts.
- **Scripts and outside files.** [src/protection.ts](src/protection.ts) sets the headers of every answer: a page loads only the app's own stylesheet and images and runs only the scripts listed there by hash, today the request form's one. A new inline script is added to `script-src` there; a `style="..."` attribute or a file from another site will not load.
- **Forms.** Every post must come from one of the app's own pages: the browser's `Sec-Fetch-Site: same-origin`, or an `Origin` equal to `BASE_URL`; anything else gets 403 before any route runs (`ownFormsOnly()` in the same file). A post that is not from a browser and proves its sender another way, like Lettermint's signed webhook, is listed as an exception in `src/app.tsx`. In tests the `Browser` sends `Origin` itself; a test that posts with `app.app.request()` adds `headers: fromOwnPage(app)`.
- **The triage list** is a list of sections in [src/triage/sections.ts](src/triage/sections.ts). A new section is its own component, loading its own requests, and one line there.
- **The request view** has three areas: actions, conversation and attachments ([src/request-view/actions.ts](src/request-view/actions.ts) and its neighbours). A ticket adds a part (an async component that gets `deps`, the request, the account and the language) in its own file and one line in the area's list. Who may open a request is `mayOpenRequest()` in [src/requests/lifecycle.ts](src/requests/lifecycle.ts), and nowhere else.
- **Unassigning** is in [src/requests/unassign.ts](src/requests/unassign.ts), part of the lifecycle. The account holding a request that is To do, In progress or Waiting, or any operator, unassigns it, with no reason asked for (`mayUnassign()`, `unassign()`); a deactivation unassigns the account's open requests (`unassignRequestsOf()`), and `unassignFromDeactivatedAccount()` unassigns one request inside a transaction of your own, for a Done request that is opened again after its handler has gone. Either way the request becomes New with no handler, the change is recorded, and a row in `request_unassignments` says how and by whom. After an Unassign or a deactivation every other active operator gets an email ([src/unassign/unassigned-email.tsx](src/unassign/unassigned-email.tsx)); reopening a Done request does not send one. The triage list shows such requests in their own section ([src/triage/unassigned.tsx](src/triage/unassigned.tsx)) instead of the New one; `unassignedMark()` is the mark, and it applies only while the request is New, so it goes once the request is assigned again.
- **Suspected spam** is decided in [src/request-form/suspected-spam.ts](src/request-form/suspected-spam.ts): the hidden field ([spam-trap.tsx](src/request-form/spam-trap.tsx)), more than 5 forms within an hour from one address, or a form sent within 3 seconds of opening it ([sent-too-fast.tsx](src/request-form/sent-too-fast.tsx)). The address is Railway's `X-Real-IP` header; without it the rate check is skipped. Tests set it with `app.browser({ address: '203.0.113.7' })`. The form carries the time it was opened in a hidden `opened` field, signed with a key kept in the database; the test browser's `post('/request', ...)` opens the form a minute earlier by the clock unless the test gives `opened` itself, and `browser.openedAMinuteAgo()` gives one for a hand-made request.
- **Held requests.** After the spam checks, [src/request-form/confirmation-limits.ts](src/request-form/confirmation-limits.ts) holds back the confirmation email when the day's cap (`settings.confirmationEmailsPerDay`) is reached, or when an Unconfirmed request from the same address already had one. `requests.held_by` says which guard held it (`HeldBy` in [held.ts](src/request-form/held.ts)), `requests.confirmation_sent_at` when the email went, and the Unconfirmed section shows the mark ([src/unconfirmed/held-mark.tsx](src/unconfirmed/held-mark.tsx)). Since an Unconfirmed request holds back its address's next email, a test that sends several gives each its own `email`; `sendRequest()` fails if no new email came.
- **Deleting a request** (`deleteRequest()` in the lifecycle) removes its row. A new table that refers to a request must use `on delete cascade`, so its rows go with it.
- **Statuses.** Unconfirmed, New, and the four a handler works through (`assignedStatuses` in the lifecycle: To do, In progress, Waiting, Done). A request has a handler (`handler_id`) exactly while it is in one of those four. Every status change after New, and each return to New, writes a row with `recordStatusChange()` in [src/requests/status-changes.ts](src/requests/status-changes.ts), in the same transaction as the change: the new status, the time and the account that did it. Assigning ([src/requests/assign.ts](src/requests/assign.ts)) writes the first.
- **The board** ([src/board/routes.tsx](src/board/routes.tsx)) shows a group for each of the four statuses whether or not it has requests. A handler sees their own requests, an operator all of them.
- **Working on a request** is in [src/requests/work.ts](src/requests/work.ts), part of the lifecycle. A note may be added by whoever may open the request (`mayAddNote()`); the status picker is for the handler holding an assigned request or any operator (`mayChangeStatus()`), among the four assigned statuses only. Done needs a note. `changeStatus()` saves the note and the change in one transaction and sends the Done email each time a request enters Done; no other change emails the requester. A Done request whose handler's account has been deactivated never goes back among the assigned statuses: leaving Done by the picker, or by a requester's message, returns it to the triage list, New and unassigned (`handlerIsGone()`). Inside a transaction of your own, `moveStatus()` moves an assigned request and records the change, and `insertNote()` ([src/requests/notes.ts](src/requests/notes.ts)) saves a note.
- **The conversation.** Each thing written on a request is drawn with `ConversationEntry` ([src/request-view/conversation-entry.tsx](src/request-view/conversation-entry.tsx)), whose `kind` (`note` or `message`) gives it its label and class, so notes and messages never look alike. Notes are never on the request page.
- **Messages** are in [src/requests/messages.ts](src/requests/messages.ts), part of the lifecycle. `mayWriteMessage()`: the handler holding the request, or any operator on any confirmed request; nobody on an Unconfirmed one. `writeStaffMessage()` saves it with its author and the account it is signed by (`signerOf()`: the handler once assigned, the writing operator while New), and emails the requester. `writeRequesterMessage()` takes the request page's secret, emails the handler (or every active operator while the request is New or its handler is deactivated) and moves a Waiting or Done request back to To do with `moveStatus()`. If that handler's account has been deactivated, the request goes back to the triage list instead, New and marked as unassigned from that account (`unassignFromDeactivatedAccount()` in `unassign.ts`). Both message forms carry a hidden `after` field, the newest message shown, so the same form sent twice saves one message and sends one email. The request page lists messages with `messagesOf()` and posts to `/r/<secret>/messages`.
- **Email to a requester** ends with `<OpenYourRequest baseUrl={settings.baseUrl} request={request} />` ([src/requester-email/open-your-request.tsx](src/requester-email/open-your-request.tsx)): the "Open your request" button to their request page and the line asking them to use it rather than Reply, in the request's language. The one exception is the "Confirm your request" email, which keeps its own Confirm button: two buttons would confuse people. An email that gets a reply address (`replyTo={await replyToFor(deps, request, 'requester')}`) passes `replyByEmail={replyTo !== undefined}`, and the line then says to reply or use the button.
- **Days waited** is `daysWaited()` in [src/requests/days-waited.ts](src/requests/days-waited.ts): whole 24-hour periods since the request was confirmed.

## Deploy

On Railway, EU region.  The service's settings are written down in [.railway/railway.ts](.railway/railway.ts) (Railway's Infrastructure as Code, which replaced `railway.json`): where the code comes from, how to build and start it, the health check, the region and the domain. Variables are not in it; they stay in Railway.

Railway does not read that file on a push. A change to it reaches Railway only when someone runs it from this folder:

```sh
npm install                     # includes Railway's SDK (`railway`, dev-only), which the file imports
railway config plan             # shows what would change, changes nothing
railway config apply            # makes the change, and starts a deployment
```

A setting changed in Railway's dashboard and not in the file is put back by the next `apply`, so change the file. What it sets today:

- Build: `npm run build`. Start: `npm start`.
- Migrations run when the app starts, before it listens. Railway sends traffic to a new deployment only once `/healthz` answers, so a deploy never serves on an old database. If a migration fails, the app stops and the old deployment keeps serving.

### The demo

Since 14 December 2026 the deployment at `murekast.telbin.dev` is a demo, not anyone's helpdesk. What differs from a deployment in use:

- **Who gets in.** Anyone can send a request through the form. The staff side is for people the owner invites: an operator creates their account at `/staff/accounts`, and they sign in with a link sent to their email.
- **Email.** Lettermint is on the Free plan, 300 emails a month, so `CONFIRMATION_EMAILS_PER_DAY` is `5`.
- **Replying by email is off:** `REPLY_EMAIL_DOMAIN` and `LETTERMINT_WEBHOOK_SECRET` are unset. To turn it on, follow [Replying by email](#replying-by-email) from step 1.
- **There are no backups.** Demo data is not worth backing up, so the `backup` service and its BorgBase repository were deleted on 14 December 2026. To have backups again, follow "Setting it up" in [docs/backup.md](docs/backup.md) from step 1.
- **To switch the site off,** remove the active deployment of the `murekast` service in Railway. The service, its variables, the domain and the database stay, and a redeploy brings it back.

For an organisation that will use it, set up the backup first and take the cap off.

### Variables on Railway

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | A reference to the Postgres service: `${{Postgres.DATABASE_URL}}` |
| `ORGANISATION_NAME` | The organisation's name |
| `OPERATOR_EMAIL` | The operator's address, the Reply-To of every email |
| `BASE_URL` | `https://murekast.example.com` |
| `LETTERMINT_API_TOKEN` | The Lettermint project's API token. Secret: only in Railway |
| `EMAIL_FROM` | A sender on the verified domain, for example `Murekast <murekast@...>` |
| `LANGUAGES`, `TOPICS`, `ALLOWED_EMAIL_DOMAINS` | Only to change the defaults (see [Settings](#settings)) |
| `REPLY_EMAIL_DOMAIN`, `LETTERMINT_WEBHOOK_SECRET` | Only to turn on replying by email (see [Replying by email](#replying-by-email)) |

Railway sets `PORT` itself. Leave `LETTERMINT_BASE_URL` unset.

### Email

Every email goes through Lettermint's HTTP API (`POST /v1/send`); Railway blocks SMTP on its lower plans. Each send asks for open and click tracking off (`settings.track_opens` and `settings.track_clicks` set to `false`), which overrides the route's own setting for that email. Lettermint documents that field only by an example, so also switch tracking off on the route in the Lettermint dashboard, and check one sent email for tracking pixels or rewritten links.

A failed send (an error from Lettermint, no connection, or no answer within 10 seconds) is written to the log with the recipient and subject, never the body, and the page carries on: what was saved stays saved. It is not retried. Search the Railway logs for `Email not sent`.

### Replying by email

Off in a deployment until it is set up. While `REPLY_EMAIL_DOMAIN` and `LETTERMINT_WEBHOOK_SECRET` are unset, every email's Reply-To is the operator address, the emails say "use the button, not Reply", and `/email/inbound` answers 404.

Once on, each email to a requester about their request (a message, the Done email), and the "requester wrote" email to whoever answers it, has a **reply address** of that request and that reader, `reply+<token>@<REPLY_EMAIL_DOMAIN>`, as its Reply-To, and `Message-ID`, `In-Reply-To` and `References` headers so their mail app keeps one conversation per request. Lettermint receives the reply and posts it, signed, to `/email/inbound`; the app finds the request by the token, accepts it only from the reader's own address (the one the request was confirmed with, or the staff account's, while that account still answers the request), removes the quoted emails and the signature, and posts it as that person's message. Every other staff email keeps the operator's Reply-To, so an internal remark can't reach a requester by email. The rules are in [src/reply-by-email/receive.ts](src/reply-by-email/receive.ts); everything about Lettermint's webhook is in [src/lettermint-inbound.ts](src/lettermint-inbound.ts). Emails that are not posted wait for an operator at the bottom of the triage list. The logs say `Email posted`, `Email not posted: <reason>`, `Email ignored: <why>` (auto-replies, bounces, spam from strangers), `Email webhook refused` (a wrong or old signature) and `Email webhook unreadable: <fields>` (Lettermint sent something the app can't read: it answers 500, so Lettermint sends it again for about 14 hours while the code is fixed).

**Setting it up**, in this order. Nothing here costs anything until step 1.

1. **Lettermint plan.** Receiving mail needs Starter or higher: €10 a month for 10,000 emails, sent and received sharing that quota, €1.50 per 1,000 more; the Free plan has no inbound (lettermint.co/pricing, 13 December 2026). Check the price again, then upgrade in the Lettermint dashboard.
2. **Inbound route.** In Lettermint, create an inbound route. Under its Settings → Attachments choose **Base64**: with Signed URLs the app gets only links, and drops images as files it can't keep. Leave the spam filter on.
3. **The reply domain.** Add `reply.murekast.example.com` to the route as a custom inbound domain. At the DNS host of `example.com`, add: type `MX`, host `reply.murekast`, priority `10`, value `lettermint.mx`. Verify it on the route's Settings page. This only touches the `reply.` subdomain: email to `murekast.example.com` and its sending records are not changed.
4. **The webhook.** Open the inbound route, choose Webhooks, then Create webhook, with the URL `https://murekast.example.com/email/inbound` (a route's webhook gets `message.inbound` and `inbound.rejected` by itself). Copy its signing secret (`whsec_...`). Lettermint retries a failed delivery for about 14 hours and pauses a webhook that keeps failing, so set step 5 soon after.
5. **Railway variables.** On the app service set `REPLY_EMAIL_DOMAIN=reply.murekast.example.com` and `LETTERMINT_WEBHOOK_SECRET=<the secret>`, both at once (the app refuses to start with only one). Railway redeploys.
6. **Check it.** On the webhook's page in Lettermint, press "Send test event": the delivery should show 200 (the app ignores test events). A 401 means the secret in Railway is not this webhook's; a 404 means the variables are not set yet. Then send yourself a request from the form with an address you can read, write a message to it from the request view, and in your mail app press Reply on that email. Within a minute the reply should be on the request, marked "sent by email", without the quoted email, and the handler should have the usual email about it. Reply to that "requester wrote" email from the handler's mailbox: it should come to your requester address as a message. Reply once from another address too: it should be at the bottom of the triage list as not posted, and nowhere in the conversation. If nothing arrives, look in Lettermint's webhook deliveries and in the Railway logs for the lines above.

To turn it off again, remove both variables: emails go back to the operator's Reply-To at the next deploy. Replies to older emails then go nowhere (the webhook answers 404 and Lettermint gives up after its retries), so also remove the webhook, or keep the plan until people stop replying.

### Backups

Railway's Hobby plan has no Postgres backups, so a deployment in use gets a second service, `backup`, built from [backup/](backup/), which dumps the database once a night and stores it encrypted in BorgBase (EU) with BorgBackup. The service is not part of the app and is not in `.railway/railway.ts` yet. The demo has none (see [The demo](#the-demo)). Setup, its variables and the restore runbook: [docs/backup.md](docs/backup.md).
