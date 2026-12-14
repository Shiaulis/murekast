import { Hono, type Context } from 'hono';
import type { AppDeps, AppEnv } from '../app.js';
import { isLanguage } from '../i18n.js';
import { Layout } from '../layout/layout.js';
import { confirmByLink, isPageSecret } from '../requests/lifecycle.js';
import { messagesOf, writeRequesterMessage } from '../requests/messages.js';
import type { RequestRow } from '../requests/tables.js';
import type { RefusedMessage } from './messages.js';
import { RequestPage } from './page.js';
import { text } from './text.js';

/**
 * The request page, `/r/<secret>`: the requester's own page for one request,
 * opened from every email to them, with no login and no expiry. Opening it
 * confirms an Unconfirmed request by link, so confirming and seeing the
 * request are one step. That is a GET that changes state, on purpose; it
 * does so only once.
 *
 * The page's message box posts to `/r/<secret>/messages`. The rules are in
 * the request lifecycle (`src/requests/messages.ts`): an unknown secret or
 * an Unconfirmed request gets the not-found page, and posting never
 * confirms anything.
 */
export function requestPageRoutes(deps: AppDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/r/:secret', async (c) => {
    keepPrivate(c);
    const secret = c.req.param('secret');
    const request = isPageSecret(secret) ? await confirmByLink(deps, secret) : undefined;
    if (!request) return notFound(c);

    return page(c, deps, request);
  });

  routes.post('/r/:secret/messages', async (c) => {
    keepPrivate(c);
    const secret = c.req.param('secret');
    const form = await c.req.formData();
    const typed = { message: String(form.get('message') ?? ''), after: String(form.get('after') ?? '') };

    const result = await writeRequesterMessage(deps, secret, typed);
    // Straight to the messages, below the request itself.
    if (result.written) return c.redirect(`/r/${secret}#messages`, 303);
    if (result.why === 'no request') return notFound(c);
    return page(c, deps, result.request, { message: typed.message, why: result.why });
  });

  // After a refused message the address is the form's. The language links
  // there, and a reload, lead back to the page itself.
  routes.get('/r/:secret/messages', (c) => {
    keepPrivate(c);
    const secret = c.req.param('secret');
    if (!isPageSecret(secret)) return notFound(c);
    const lang = c.req.query('lang');
    return c.redirect(`/r/${secret}${isLanguage(lang) ? `?lang=${lang}` : ''}`, 303);
  });

  return routes;
}

/** The secret is in the address: keep it out of other sites' logs, search engines and caches. */
function keepPrivate(c: Context<AppEnv>): void {
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Robots-Tag', 'noindex');
  c.header('Cache-Control', 'no-store');
}

/** The request page, with a refused message shown again in its box when there is one. */
async function page(c: Context<AppEnv>, deps: AppDeps, request: RequestRow, refused?: RefusedMessage) {
  // The request's own language, unless the requester picked one with the language links.
  if (!isLanguage(c.req.query('lang'))) c.set('lang', request.language);

  const messages = await messagesOf(deps.db, request.id);
  return c.html(
    <Layout c={c} title={text[c.var.lang].title}>
      <RequestPage lang={c.var.lang} settings={deps.settings} request={request} messages={messages} refused={refused} />
    </Layout>,
    refused ? 422 : 200,
  );
}

/** One page for every reason a request isn't found, so it gives nothing away. */
function notFound(c: Context<AppEnv>) {
  const t = text[c.var.lang];
  return c.html(
    <Layout c={c} title={t.notFoundTitle}>
      <h1>{t.notFoundTitle}</h1>
      <p>{t.notFoundBody}</p>
    </Layout>,
    404,
  );
}
