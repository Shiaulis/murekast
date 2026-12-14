import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import type { Account } from './accounts.js';
import { accountOfSession, endOtherSessions, endSession, sessionLifetimeSeconds, startSession } from './sessions.js';
import { rememberWhereToReturn } from './return-to.js';
import { text } from './text.js';

/** Where anyone without a session is sent. */
export const signInPath = '/sign-in';

const sessionCookie = 'session';

type GuardDeps = Pick<AppDeps, 'db' | 'clock'>;

/**
 * What a staff page finds on `c.var`: everything in `AppEnv`, and the
 * account that is signed in (`id`, `role`, `displayName`, `language`).
 */
export interface StaffEnv {
  Variables: AppEnv['Variables'] & { account: Account };
}

/**
 * Protects a staff page: for operators and handlers alike. Without a
 * session of an active account the visitor is sent to the sign-in page.
 * With one, `c.var.account` is who they are and the page is in their
 * language.
 *
 *   const routes = new Hono<StaffEnv>();
 *   routes.get('/board', requireStaff(deps), (c) => { c.var.account.id ... });
 *
 * Give it to each route, or to a path of your own (`routes.use('/board/*',
 * requireStaff(deps))`). Never `routes.use(requireStaff(deps))` with no
 * path: areas are mounted at `/`, so that would guard every page mounted
 * after yours.
 */
export function requireStaff(deps: GuardDeps): MiddlewareHandler<StaffEnv> {
  return async (c, next) => {
    if (!(await enter(c, deps))) return toSignIn(c);
    await next();
  };
}

/** Like `requireStaff`, for pages only an operator may use. A handler gets a 403 page. */
export function requireOperator(deps: GuardDeps): MiddlewareHandler<StaffEnv> {
  return async (c, next) => {
    const account = await enter(c, deps);
    if (!account) return toSignIn(c);
    if (account.role !== 'operator') {
      const t = text[c.var.lang];
      return c.html(
        <Layout c={c} title={t.operatorOnlyTitle}>
          <h1>{t.operatorOnlyTitle}</h1>
          <p>{t.operatorOnlyBody}</p>
        </Layout>,
        403,
      );
    }
    await next();
  };
}

/** Sends a visitor with no session to sign in, remembering the page they asked for so sign-in can return there. */
function toSignIn(c: Context<StaffEnv>): Response {
  rememberWhereToReturn(c);
  return c.redirect(signInPath, 303);
}

/** Finds who is signed in and, if someone is, sets `account` and the page's language. */
async function enter(c: Context<StaffEnv>, deps: GuardDeps): Promise<Account | undefined> {
  const account = await signedInAccount(c, deps);
  if (!account) return undefined;
  c.set('account', account);
  if (c.var.settings.languages.includes(account.language)) c.set('lang', account.language);
  return account;
}

/** The account signed in on this device, if any. For pages that only want to know. */
export async function signedInAccount(c: Context, deps: GuardDeps): Promise<Account | undefined> {
  const token = getCookie(c, sessionCookie);
  return token ? accountOfSession(deps.db, deps.clock, token) : undefined;
}

/**
 * Signs this device in as an account: the one thing a sign-in method does
 * once it has made sure who is there.
 */
export async function startSessionOnThisDevice(c: Context<AppEnv>, deps: GuardDeps, accountId: number): Promise<void> {
  const { token } = await startSession(deps.db, deps.clock, accountId);
  setCookie(c, sessionCookie, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: c.var.settings.baseUrl.startsWith('https:'),
    maxAge: sessionLifetimeSeconds,
  });
}

/** Signs this device out. */
export async function endSessionOnThisDevice(c: Context, deps: GuardDeps): Promise<void> {
  const token = getCookie(c, sessionCookie);
  if (token) await endSession(deps.db, token);
  deleteCookie(c, sessionCookie, { path: '/' });
}

/** Signs the account that is signed in here out on every other device. This device stays signed in. */
export async function endSessionsOnOtherDevices(c: Context<StaffEnv>, deps: GuardDeps): Promise<void> {
  const token = getCookie(c, sessionCookie);
  if (token) await endOtherSessions(deps.db, c.var.account.id, token);
}
