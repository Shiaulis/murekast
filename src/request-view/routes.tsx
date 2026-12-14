import { Hono, type Context } from 'hono';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { findRequest, mayOpenRequest } from '../requests/lifecycle.js';
import { returnedToTriageNotice } from './path.js';
import { RequestView } from './view.js';
import { text } from './text.js';

/**
 * The staff request view, `/requests/<id>`, in any status. Who may open
 * which request is decided by `mayOpenRequest` in the request lifecycle;
 * anyone else gets the same not-found page as for a request that doesn't
 * exist, so it gives nothing away.
 */
export function requestViewRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.get('/requests/:id', requireStaff(deps), async (c) => {
    const request = await findRequest(deps.db, c.req.param('id'));
    if (!request || !mayOpenRequest(c.var.account, request)) return notFound(c);

    return c.html(
      <Layout c={c} title={text[c.var.lang].title(request.requester_name)}>
        <RequestView
          deps={deps}
          request={request}
          account={c.var.account}
          lang={c.var.lang}
          returnedToTriage={c.req.query(returnedToTriageNotice) !== undefined}
        />
      </Layout>,
    );
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}

function notFound(c: Context<StaffEnv>) {
  const t = text[c.var.lang];
  return c.html(
    <Layout c={c} title={t.notFoundTitle}>
      <h1>{t.notFoundTitle}</h1>
      <p>{t.notFoundBody}</p>
    </Layout>,
    404,
  );
}
