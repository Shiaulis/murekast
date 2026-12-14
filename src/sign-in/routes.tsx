import { Hono } from 'hono';
import {
  endSessionOnThisDevice,
  requireStaff,
  signedInAccount,
  signInPath,
  startSessionOnThisDevice,
  type StaffEnv,
} from '../accounts/guard.js';
import { takeWhereToReturn } from '../accounts/return-to.js';
import '../accounts/tables.js';
import type { AppDeps, AppEnv } from '../app.js';
import { BoardLink } from '../board/link.js';
import { Layout } from '../layout/layout.js';
import { TriageLink } from '../triage/link.js';
import { emailLinkSignIn } from './email-link.js';
import type { SignIn } from './method.js';
import { text } from './text.js';

/** Where someone lands after signing in. */
export const staffHomePath = '/staff';

/**
 * Signing in and out, and the page staff land on.
 *
 * How someone proves who they are is a sign-in method (`method.ts`); what
 * happens afterwards is the same for all of them and is here: a session on
 * this device, then the page that was asked for, or the staff home page.
 */
export function signInRoutes(deps: AppDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  const signIn: SignIn = async (c, accountId) => {
    await startSessionOnThisDevice(c, deps, accountId);
    // Back to the page that was asked for before signing in, if this browser remembers one.
    return c.redirect(takeWhereToReturn(c) ?? staffHomePath, 303);
  };

  // Someone already signed in has nothing to do on the sign-in page.
  routes.get(signInPath, async (c, next) => {
    if (await signedInAccount(c, deps)) return c.redirect(staffHomePath, 303);
    await next();
  });
  routes.route('/', emailLinkSignIn(deps, signIn));

  // A POST, so a link or an image on another site can't sign anyone out.
  routes.post('/sign-out', async (c) => {
    await endSessionOnThisDevice(c, deps);
    return c.redirect(signInPath, 303);
  });

  const staff = new Hono<StaffEnv>();
  staff.get(staffHomePath, requireStaff(deps), (c) => {
    const t = text[c.var.lang];
    const { displayName, email } = c.var.account;
    return c.html(
      <Layout c={c} title={t.staffTitle}>
        <h1>{t.staffTitle}</h1>
        <p>{t.signedInAs(displayName, email)}</p>
        <BoardLink lang={c.var.lang} />
        <TriageLink account={c.var.account} lang={c.var.lang} />
        <ul class="staff-links">
          <li>
            <a href="/staff/profile">{t.profile}</a>
          </li>
          {c.var.account.role === 'operator' && (
            <li>
              <a href="/staff/accounts">{t.accounts}</a>
            </li>
          )}
        </ul>
        <form method="post" action="/sign-out">
          <button type="submit">{t.signOut}</button>
        </form>
      </Layout>,
    );
  });
  routes.route('/', staff);

  return routes;
}
