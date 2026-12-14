import { Hono, type Context } from 'hono';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { saveRequestImage } from '../request-images/store.js';
import { createRequest } from '../requests/lifecycle.js';
import { sendCapWarningEmails } from './cap-warning-email.js';
import { sendConfirmRequestEmail } from './confirm-email.js';
import { confirmationLimit, firstCapWarningToday } from './confirmation-limits.js';
import { RequestForm } from './form.js';
import type { ImageFieldState } from './image-field.js';
import { checkPostedImage, limitFormSize, typedValues } from './image-upload.js';
import { openedStamp, stampToKeep } from './sent-too-fast.js';
import { suspectedSpam } from './suspected-spam.js';
import { text } from './text.js';
import { checkRequestForm, emptyForm, type FormErrors, type FormValues } from './validation.js';

/**
 * The public request form: anyone with the link sends a request, which is
 * stored as Unconfirmed, and gets a "Confirm your request" email.
 */
export function requestFormRoutes(deps: AppDeps): Hono<AppEnv> {
  const { settings } = deps;
  const routes = new Hono<AppEnv>();

  routes.get('/request', async (c) => {
    const t = text[c.var.lang];
    const opened = await openedStamp(deps);
    return c.html(
      <Layout c={c} title={t.title}>
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
        <RequestForm lang={c.var.lang} settings={settings} values={emptyForm} errors={{}} opened={opened} />
      </Layout>,
    );
  });

  /** The form again, with what was typed and what needs fixing. */
  const formAgain = async (
    c: Context<AppEnv>,
    values: FormValues,
    errors: FormErrors,
    image: ImageFieldState,
    status: 413 | 422,
    body: Record<string, unknown> = {},
  ) => {
    const t = text[c.var.lang];
    const opened = await stampToKeep(deps, body);
    return c.html(
      <Layout c={c} title={t.title}>
        <h1>{t.title}</h1>
        <RequestForm lang={c.var.lang} settings={settings} values={values} errors={errors} image={image} opened={opened} />
      </Layout>,
      status,
    );
  };

  const tooLarge = limitFormSize((c, typed) =>
    formAgain(c, typed, {}, { error: 'tooLarge', chooseAgain: true }, 413),
  );

  routes.post('/request', tooLarge, async (c) => {
    const lang = c.var.lang;
    const body = await c.req.parseBody();
    const checked = checkRequestForm(body, settings);
    const posted = await checkPostedImage(body['image']);

    if (!checked.ok || 'error' in posted) {
      const image = { error: 'error' in posted ? posted.error : undefined, chooseAgain: posted.sent };
      const values = checked.ok ? typedValues(body) : checked.values;
      return formAgain(c, values, checked.ok ? {} : checked.errors, image, 422, body);
    }

    // A request a guard catches is kept, but gets no confirmation email (held.ts).
    const spam = await suspectedSpam(deps, c.req.raw.headers, body);
    const heldBy = spam ?? (await confirmationLimit(deps, checked.request.requesterEmail));
    // The request and its image are saved together or not at all.
    const request = await deps.db.transaction().execute(async (db) => {
      const created = await createRequest(
        { db, clock: deps.clock },
        { ...checked.request, language: lang },
        { suspectedSpam: spam !== undefined, heldBy },
      );
      if (posted.sent) await saveRequestImage(db, created.id, posted.image);
      return created;
    });
    if (heldBy === undefined) await sendConfirmRequestEmail(deps, request);
    if (heldBy === 'daily-cap' && (await firstCapWarningToday(deps))) await sendCapWarningEmails(deps);
    // A new page, so reloading it doesn't send the request twice. Suspected
    // spam and a held address see the usual page, whose wording stays true
    // for them; only the daily cap, which says nothing about the address,
    // has its own.
    const page = heldBy === 'daily-cap' ? '/request/saved' : '/request/sent';
    return c.redirect(`${page}?lang=${lang}`, 303);
  });

  routes.get('/request/sent', (c) => {
    const t = text[c.var.lang];
    return c.html(
      <Layout c={c} title={t.sentTitle}>
        <h1>{t.sentTitle}</h1>
        <p>{t.sentBody}</p>
        <p class="hint">{t.sentSpam}</p>
        <p class="hint">{t.sentEarlier}</p>
      </Layout>,
    );
  });

  /** After a request the daily cap held: no email is coming, and nothing more is needed. */
  routes.get('/request/saved', (c) => {
    const t = text[c.var.lang];
    return c.html(
      <Layout c={c} title={t.savedTitle}>
        <h1>{t.savedTitle}</h1>
        <p>{t.savedBody}</p>
        <p>{t.savedNothingToDo}</p>
      </Layout>,
    );
  });

  return routes;
}
