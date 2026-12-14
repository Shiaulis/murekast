import { Hono, type Context } from 'hono';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { boardPath } from '../board/routes.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath } from '../request-view/path.js';
import { text as viewText } from '../request-view/text.js';
import { findRequest } from '../requests/lifecycle.js';
import { unassign } from '../requests/unassign.js';
import { sendUnassignedEmails } from './unassigned-email.js';
import { text } from './text.js';

/**
 * The Unassign button posts here: the account holding the request, or an
 * operator, whoever holds it. The rules are in the request lifecycle
 * (`src/requests/unassign.ts`). Someone who may not open the request gets
 * the request view's not-found page; any other refusal is a short page
 * saying why. Once it is unassigned, every other active operator gets an
 * email.
 *
 * A handler lands on the board afterwards, since the request is no longer
 * theirs to open; an operator stays on the request.
 */
export function unassignRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.post('/requests/:id/unassign', requireStaff(deps), async (c) => {
    const id = c.req.param('id');

    const result = await unassign(deps, c.var.account, id);
    if (result.unassigned) {
      await sendUnassignedEmails(deps, { ...result, by: c.var.account });
      return c.redirect(c.var.account.role === 'operator' ? requestViewPath({ id }) : boardPath, 303);
    }

    const t = text[c.var.lang];
    switch (result.why) {
      case 'done':
        return refused(c, deps, id, t.refusedDone);
      case 'not assigned':
        return refused(c, deps, id, t.refusedNotAssigned);
      default:
        return notFound(c);
    }
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}

/** A short page saying why the request was not unassigned. */
async function refused(c: Context<StaffEnv>, deps: AppDeps, id: string, why: string) {
  const request = await findRequest(deps.db, id);
  if (!request) return notFound(c);
  const t = text[c.var.lang];
  return c.html(
    <Layout c={c} title={t.refusedTitle}>
      <h1>{t.refusedTitle}</h1>
      <p>{viewText[c.var.lang].title(request.requester_name)}</p>
      <p class="error">{why}</p>
      <p>
        <a href={requestViewPath(request)}>{t.back}</a>
      </p>
    </Layout>,
    409,
  );
}

/** The request view's not-found page, so a missing request looks the same everywhere. */
function notFound(c: Context<StaffEnv>) {
  const t = viewText[c.var.lang];
  return c.html(
    <Layout c={c} title={t.notFoundTitle}>
      <h1>{t.notFoundTitle}</h1>
      <p>{t.notFoundBody}</p>
    </Layout>,
    404,
  );
}
