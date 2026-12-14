import { Hono, type Context } from 'hono';
import { requireOperator, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath } from '../request-view/path.js';
import { text as viewText } from '../request-view/text.js';
import { confirmByHand, deleteRequest, findRequest } from '../requests/lifecycle.js';
import { triagePath } from '../triage/routes.js';
import { text } from './text.js';

/**
 * Confirming a request by hand and deleting one, operators only. Both are
 * forms that post, so a link opened by accident changes nothing. Deleting
 * first shows a page that asks, which works without JavaScript.
 */
export function unconfirmedRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.post('/requests/:id/confirm', requireOperator(deps), async (c) => {
    const request = await findRequest(deps.db, c.req.param('id'));
    if (!request) return notFound(c);
    // Already confirmed (by link, by hand, or a second press): nothing changes.
    await confirmByHand(deps, c.var.account, request.id);
    return c.redirect(requestViewPath(request), 303);
  });

  staff.get('/requests/:id/delete', requireOperator(deps), async (c) => {
    const request = await findRequest(deps.db, c.req.param('id'));
    if (!request) return notFound(c);
    const t = text[c.var.lang];
    return c.html(
      <Layout c={c} title={t.deleteTitle}>
        <h1>{t.deleteTitle}</h1>
        <p>{t.deleteBody(request.requester_name)}</p>
        <p>
          <strong>{t.deleteCannotUndo}</strong>
        </p>
        <form method="post" action={c.req.path}>
          <button type="submit" class="danger">
            {t.deleteYes}
          </button>
        </form>
        <p>
          <a href={requestViewPath(request)}>{t.deleteNo}</a>
        </p>
      </Layout>,
    );
  });

  staff.post('/requests/:id/delete', requireOperator(deps), async (c) => {
    const request = await findRequest(deps.db, c.req.param('id'));
    if (!request || !(await deleteRequest(deps, c.var.account, request.id))) return notFound(c);
    return c.redirect(triagePath, 303);
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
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
