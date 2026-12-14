import { Hono, type Context } from 'hono';
import { requireOperator, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath } from '../request-view/path.js';
import { text as viewText } from '../request-view/text.js';
import { assignRequest, correctTopicAndPriority } from '../requests/assign.js';
import { text } from './text.js';

/**
 * Assigning a request and correcting its topic and priority, operators
 * only. Both are forms in the request view that post here. The rules are in
 * the request lifecycle (`src/requests/assign.ts`); a refusal is shown as a
 * page that says why and changes nothing.
 */
export function assignmentRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.post('/requests/:id/assign', requireOperator(deps), async (c) => {
    const id = c.req.param('id');
    const form = await c.req.formData();
    const chosen = String(form.get('handler') ?? '');
    const handlerId = /^[1-9][0-9]{0,8}$/.test(chosen) ? Number(chosen) : Number.NaN;

    const result = await assignRequest(deps, c.var.account, id, handlerId);
    if (result.assigned) return c.redirect(requestViewPath(result.request), 303);

    const t = text[c.var.lang];
    switch (result.why) {
      case 'unconfirmed':
        return refused(c, id, t.refusedUnconfirmed, 409);
      case 'not new':
        return refused(c, id, t.refusedNotNew, 409);
      case 'no handler':
        return refused(c, id, t.refusedHandler, 422);
      default:
        return notFound(c);
    }
  });

  staff.post('/requests/:id/topic-and-priority', requireOperator(deps), async (c) => {
    const id = c.req.param('id');
    const form = await c.req.formData();
    const result = await correctTopicAndPriority(deps, c.var.account, id, {
      topic: String(form.get('topic') ?? ''),
      priority: String(form.get('priority') ?? ''),
    });
    if (result.corrected) return c.redirect(requestViewPath({ id }), 303);

    const t = text[c.var.lang];
    switch (result.why) {
      case 'no topic':
        return refused(c, id, t.refusedTopic, 422);
      case 'no priority':
        return refused(c, id, t.refusedPriority, 422);
      default:
        return notFound(c);
    }
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}

function refused(c: Context<StaffEnv>, requestId: string, why: string, status: 409 | 422) {
  const t = text[c.var.lang];
  return c.html(
    <Layout c={c} title={t.refusedTitle}>
      <h1>{t.refusedTitle}</h1>
      <p class="error">{why}</p>
      <p>
        <a href={requestViewPath({ id: requestId })}>{t.back}</a>
      </p>
    </Layout>,
    status,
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
