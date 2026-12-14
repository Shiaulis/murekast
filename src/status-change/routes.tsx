import { Hono, type Context } from 'hono';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath, returnedToTriageNotice } from '../request-view/path.js';
import { text as viewText } from '../request-view/text.js';
import { findRequest } from '../requests/lifecycle.js';
import { noteMaxLength } from '../requests/notes.js';
import { changeStatus } from '../requests/work.js';
import { StatusForm } from './status-form.js';
import { text } from './text.js';

/**
 * The status picker posts here: the handler holding the request or any
 * operator. The rules are in the request lifecycle (`src/requests/work.ts`).
 * Someone who may not open the request gets the request view's not-found
 * page; any other refusal shows the picker again with what was picked and
 * typed, and why. A request that went back to the triage list instead of
 * to the picked status lands on the request view with a notice saying so.
 */
export function statusChangeRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.post('/requests/:id/status', requireStaff(deps), async (c) => {
    const id = c.req.param('id');
    const form = await c.req.formData();
    const asked = { status: String(form.get('status') ?? ''), note: String(form.get('note') ?? '') };

    const result = await changeStatus(deps, c.var.account, id, asked);
    if (!('why' in result)) {
      const notice = result.returnedToTriage ? `?${returnedToTriageNotice}` : '';
      return c.redirect(`${requestViewPath(result.request)}${notice}`, 303);
    }

    const t = text[c.var.lang];
    switch (result.why) {
      case 'note needed':
        return refused(c, deps, id, asked, t.refusedNoteNeeded, 422);
      case 'too long':
        return refused(c, deps, id, asked, t.refusedTooLong(noteMaxLength), 422);
      case 'no status':
        return refused(c, deps, id, asked, t.refusedNoStatus, 422);
      case 'not assigned':
        return refused(c, deps, id, asked, t.refusedNotAssigned, 409);
      default:
        return notFound(c);
    }
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}

async function refused(
  c: Context<StaffEnv>,
  deps: AppDeps,
  id: string,
  asked: { status: string; note: string },
  why: string,
  status: 409 | 422,
) {
  const request = await findRequest(deps.db, id);
  if (!request) return notFound(c);
  const t = text[c.var.lang];
  return c.html(
    <Layout c={c} title={t.refusedTitle}>
      <h1>{t.refusedTitle}</h1>
      <p>{viewText[c.var.lang].title(request.requester_name)}</p>
      {status === 409 ? (
        <p class="error">{why}</p>
      ) : (
        <StatusForm request={request} lang={c.var.lang} picked={asked.status} note={asked.note} error={why} />
      )}
      <p>
        <a href={requestViewPath(request)}>{t.back}</a>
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
