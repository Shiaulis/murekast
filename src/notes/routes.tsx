import { Hono, type Context } from 'hono';
import { requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { requestViewPath } from '../request-view/path.js';
import { text as viewText } from '../request-view/text.js';
import { findRequest } from '../requests/lifecycle.js';
import { noteMaxLength } from '../requests/notes.js';
import { addNote } from '../requests/work.js';
import { NoteForm } from './notes-part.js';
import { text } from './text.js';

/**
 * The note form posts here: the handler holding the request or any
 * operator. The rules are in the request lifecycle (`src/requests/work.ts`).
 * Someone who may not open the request gets the request view's not-found
 * page; an empty or too long note shows the form again with what was typed.
 */
export function notesRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.post('/requests/:id/notes', requireStaff(deps), async (c) => {
    const id = c.req.param('id');
    const typed = String((await c.req.formData()).get('note') ?? '');

    const result = await addNote(deps, c.var.account, id, typed);
    // Straight to the notes: the form is far down the request view.
    if (result.added) return c.redirect(`${requestViewPath({ id })}#notes`, 303);

    const t = text[c.var.lang];
    const request = result.why === 'no request' ? undefined : await findRequest(deps.db, id);
    if (!request) return notFound(c);
    const why = result.why === 'empty' ? t.refusedEmpty : t.refusedTooLong(noteMaxLength);
    return c.html(
      <Layout c={c} title={t.refusedTitle}>
        <h1>{t.refusedTitle}</h1>
        <p>{viewText[c.var.lang].title(request.requester_name)}</p>
        <NoteForm request={request} lang={c.var.lang} note={typed} error={why} />
        <p>
          <a href={requestViewPath(request)}>{t.back}</a>
        </p>
      </Layout>,
      422,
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
