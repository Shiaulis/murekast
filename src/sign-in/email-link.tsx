import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { findActiveAccountByEmail, normaliseEmail, type Account } from '../accounts/accounts.js';
import { signInPath } from '../accounts/guard.js';
import { sessionLifetimeDays } from '../accounts/sessions.js';
import { hashToken, newToken } from '../accounts/tokens.js';
import type { AppDeps, AppEnv } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import { SignInCard } from './card.js';
import type { SignInMethod } from './method.js';
import './tables.js';
import { text } from './text.js';

/** A link works this long, and once. */
const linkLifetimeMinutes = 15;

/**
 * No more than this many links that still work per account. The operator
 * address is public (it is every email's Reply-To), so without a cap
 * anyone could use up the month's emails by asking again and again.
 */
const mostLinksAtOnce = 5;

const emailSchema = z.string().transform(normaliseEmail).pipe(z.email());

/**
 * Sign-in with a one-time link sent by email.
 *
 * - `GET /sign-in`: the page that asks for an email.
 * - `POST /sign-in`: sends a link if the email belongs to an active account,
 *   and shows the same "check your email" page either way.
 * - `GET /sign-in/link/:token`: a page with one button. Opening the link
 *   does not use it, because mail scanners open links before people do.
 * - `POST /sign-in/link/:token`: uses the link and signs in.
 */
export const emailLinkSignIn: SignInMethod = (deps, signIn) => {
  const routes = new Hono<AppEnv>();

  routes.get(signInPath, (c) => c.html(<AskForEmail c={c} />));

  routes.post(signInPath, async (c) => {
    const form = await c.req.formData();
    const email = emailSchema.safeParse(form.get('email'));
    if (!email.success) {
      return c.html(<AskForEmail c={c} entered={String(form.get('email') ?? '')} invalid />, 422);
    }

    // The lookup and the new token happen whether or not the account exists,
    // and the page is the same. Saving the link and sending the email happen
    // only for a known one, so the answer still takes longer for it.
    const account = await findActiveAccountByEmail(deps.db, email.data);
    const token = newToken();
    const tokenHash = hashToken(token);
    if (account && (await saveLink(deps, account.id, tokenHash))) {
      try {
        await sendLink(deps, account, token);
      } catch (error) {
        // Whoever asked sees the same page as for an unknown email.
        console.error('The sign-in email could not be sent', error);
      }
    }

    // The address as typed (tidied), known or not, so the page still gives nothing away.
    return c.html(<CheckEmail c={c} email={email.data} />);
  });

  routes.get(`${signInPath}/link/:token`, async (c) => {
    if (!(await linkWorks(deps, c.req.param('token')))) return c.html(<LinkDead c={c} />, 400);
    const t = text[c.var.lang];
    // The address holds the token: keep it out of the Referer of anything the page leads to.
    c.header('Referrer-Policy', 'no-referrer');
    return c.html(
      <SignInCard c={c} title={t.confirmTitle}>
        <h1>{t.confirmTitle}</h1>
        <p>{t.confirmBody(sessionLifetimeDays)}</p>
        <form method="post" action={c.req.path}>
          <button type="submit">{t.confirmButton}</button>
        </form>
      </SignInCard>,
    );
  });

  routes.post(`${signInPath}/link/:token`, async (c) => {
    const accountId = await useLink(deps, c.req.param('token'));
    if (accountId === undefined) return c.html(<LinkDead c={c} />, 400);
    return signIn(c, accountId);
  });

  return routes;
};

/** Saves the hash of a new link. False when the account already has as many as it may. */
async function saveLink({ db, clock }: AppDeps, accountId: number, tokenHash: string): Promise<boolean> {
  const now = clock.now();
  await db.deleteFrom('sign_in_links').where('expires_at', '<=', now).execute();
  const { count } = await db
    .selectFrom('sign_in_links')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('account_id', '=', accountId)
    .where('used_at', 'is', null)
    .executeTakeFirstOrThrow();
  if (Number(count) >= mostLinksAtOnce) return false;
  await db
    .insertInto('sign_in_links')
    .values({
      account_id: accountId,
      token_hash: tokenHash,
      created_at: now,
      expires_at: new Date(now.getTime() + linkLifetimeMinutes * 60 * 1000),
    })
    .execute();
  return true;
}

/** In the account's language, and with no priority: a sign-in email is not about a request. */
async function sendLink({ mailer, settings }: AppDeps, account: Account, token: string): Promise<void> {
  const t = text[account.language];
  const link = `${settings.baseUrl}${signInPath}/link/${token}`;
  await mailer.send({
    to: account.email,
    subject: t.emailSubject(settings.organisationName),
    language: account.language,
    body: (
      <>
        <p>{t.emailGreeting(account.displayName)}</p>
        <p>{t.emailBody}</p>
        <p>
          <a href={link} style={emailButtonStyle}>
            {t.emailButton}
          </a>
        </p>
        <p>{t.emailIgnore}</p>
      </>
    ),
  });
}

/** Whether pressing the button would sign someone in. Changes nothing. */
async function linkWorks({ db, clock }: AppDeps, token: string): Promise<boolean> {
  const row = await db
    .selectFrom('sign_in_links')
    .innerJoin('accounts', 'accounts.id', 'sign_in_links.account_id')
    .select('sign_in_links.id')
    .where('sign_in_links.token_hash', '=', hashToken(token))
    .where('sign_in_links.used_at', 'is', null)
    .where('sign_in_links.expires_at', '>', clock.now())
    .where('accounts.active', '=', true)
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Uses the link up and returns whose it was. One statement, so of two
 * presses at the same moment only one signs in.
 */
async function useLink({ db, clock }: AppDeps, token: string): Promise<number | undefined> {
  const now = clock.now();
  const row = await db
    .updateTable('sign_in_links')
    .set({ used_at: now })
    .where('token_hash', '=', hashToken(token))
    .where('used_at', 'is', null)
    .where('expires_at', '>', now)
    .where('account_id', 'in', (eb) => eb.selectFrom('accounts').select('id').where('active', '=', true))
    .returning('account_id')
    .executeTakeFirst();
  return row?.account_id;
}

function AskForEmail(props: { c: Context<AppEnv>; entered?: string; invalid?: boolean }) {
  const t = text[props.c.var.lang];
  return (
    <SignInCard
      c={props.c}
      title={t.signInTitle}
      // Requesters reach this page from the home page's footer, but have no account.
      below={
        <p class="sign-in-below">
          {t.noAccount} <a href="/request">{t.sendRequest}</a>
        </p>
      }
    >
      <h1>{t.signInTitle}</h1>
      <p>{t.signInIntro}</p>
      <form method="post" action={signInPath}>
        <div class="field">
          <label for="email">{t.emailLabel}</label>
          <input
            id="email"
            name="email"
            type="email"
            autocomplete="email"
            required
            value={props.entered ?? ''}
            aria-invalid={props.invalid ? 'true' : undefined}
            aria-describedby={props.invalid ? 'email-error' : undefined}
          />
          {props.invalid && (
            <p class="error" id="email-error">
              {t.emailInvalid}
            </p>
          )}
        </div>
        <button type="submit">{t.sendLink}</button>
      </form>
    </SignInCard>
  );
}

/** After asking: the same for an address with an account and one without. */
function CheckEmail(props: { c: Context<AppEnv>; email: string }) {
  const t = text[props.c.var.lang];
  return (
    <SignInCard c={props.c} title={t.checkEmailTitle}>
      <h1>{t.checkEmailTitle}</h1>
      <p>
        {t.checkEmailIf}
        <strong>{props.email}</strong>
        {t.checkEmailSent}
      </p>
      <p>{t.checkEmailNothing}</p>
      <div class="sign-in-actions">
        {/* Asks again for the same address; the cap on links still applies. */}
        <form method="post" action={signInPath}>
          <input type="hidden" name="email" value={props.email} />
          <button type="submit" class="secondary">
            {t.sendAgain}
          </button>
        </form>
        <a href={signInPath}>{t.useAnotherAddress}</a>
      </div>
    </SignInCard>
  );
}

function LinkDead(props: { c: Context<AppEnv> }) {
  const t = text[props.c.var.lang];
  return (
    <SignInCard c={props.c} title={t.linkDeadTitle}>
      <h1>{t.linkDeadTitle}</h1>
      <p>{t.linkDeadBody}</p>
      <a class="button" href={signInPath}>
        {t.askForNewLink}
      </a>
    </SignInCard>
  );
}
