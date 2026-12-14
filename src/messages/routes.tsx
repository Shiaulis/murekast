import { Hono, type Context } from 'hono';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath } from '../request-view/path.js';
import { text as viewText } from '../request-view/text.js';
import { findRequest } from '../requests/lifecycle.js';
import { messageMaxLength, writeStaffMessage } from '../requests/messages.js';
import { MessageForm } from './messages-part.js';
import { text } from './text.js';

/**
 * The staff message form posts here: the handler holding the request or
 * any operator. The rules are in the request lifecycle
 * (`src/requests/messages.ts`). Someone who may not open the request gets
 * the request view's not-found page; an Unconfirmed request is refused; an
 * empty or too long message shows the form again with what was typed.
 */
export function messagesRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.post('/requests/:id/messages', requireStaff(deps), async (c) => {
    const id = c.req.param('id');
    const form = await c.req.formData();
    const typed = { message: String(form.get('message') ?? ''), after: String(form.get('after') ?? '') };

    const result = await writeStaffMessage(deps, c.var.account, id, typed);
    // Straight to the messages: the form is far down the request view.
    if (result.written) return c.redirect(`${requestViewPath({ id })}#messages`, 303);

    const t = text[c.var.lang];
    const request = result.why === 'no request' ? undefined : await findRequest(deps.db, id);
    if (!request) return notFound(c);
    const unconfirmed = result.why === 'unconfirmed';
    const why = unconfirmed ? t.refusedUnconfirmed : result.why === 'empty' ? t.refusedEmpty : t.refusedTooLong(messageMaxLength);
    return c.html(
      <Layout c={c} title={t.refusedTitle}>
        <h1>{t.refusedTitle}</h1>
        <p>{viewText[c.var.lang].title(request.requester_name)}</p>
        {unconfirmed ? (
          <p class="error">{why}</p>
        ) : (
          <MessageForm request={request} lang={c.var.lang} after={typed.after} message={typed.message} error={why} />
        )}
        <p>
          <a href={requestViewPath(request)}>{t.back}</a>
        </p>
      </Layout>,
      unconfirmed ? 409 : 422,
    );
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
