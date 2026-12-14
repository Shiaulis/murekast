import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Settings } from '../settings.js';

/**
 * Where to go after signing in: the staff page someone asked for while
 * signed out, for example the request a link in an email leads to.
 *
 * It is kept in a cookie in the browser that asked, and nowhere else: not in
 * the sign-in form, not in the emailed link. So nobody can choose where
 * someone else lands, for example by asking for a sign-in link in their
 * name. The cost is that it works only when the sign-in link is opened in
 * the same browser; otherwise the person lands on the staff home page.
 *
 * The cookie is still only a hint from a browser, so it is checked again
 * when it is read: only a path of this app is ever followed.
 */
const returnCookie = 'return_to';

/** Longer than a sign-in link lasts (15 minutes), short enough not to surprise anyone later. */
const rememberSeconds = 30 * 60;

/** Remembers the page this GET asked for, just before the visitor is sent to sign in. */
export function rememberWhereToReturn(c: Context): void {
  if (c.req.method !== 'GET') return;
  const { baseUrl } = c.var.settings as Settings;
  const asked = new URL(c.req.url);
  const path = localPath(asked.pathname + asked.search, baseUrl);
  if (!path) return;
  setCookie(c, returnCookie, path, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: baseUrl.startsWith('https:'),
    maxAge: rememberSeconds,
  });
}

/** The remembered page, if there is one and it is a path of this app. It is forgotten either way. */
export function takeWhereToReturn(c: Context): string | undefined {
  const remembered = getCookie(c, returnCookie);
  if (remembered === undefined) return undefined;
  deleteCookie(c, returnCookie, { path: '/' });
  return localPath(remembered, (c.var.settings as Settings).baseUrl);
}

/**
 * The value as a path of this app (path and query), or undefined. Refused:
 * anything with a scheme or a host, `//host`, backslashes (browsers read
 * `/\\host` as `//host`), control characters and spaces (browsers drop tabs
 * and line breaks, so `/<tab>/host` becomes `//host`), anything that does
 * not resolve to this app's own origin, and the sign-in pages themselves.
 */
export function localPath(value: string, baseUrl: string): string | undefined {
  if (value.length === 0 || value.length > 2000) return undefined;
  if (!value.startsWith('/') || value.startsWith('//')) return undefined;
  if (/[\\\u0000- \u007f-\u009f]/.test(value)) return undefined;
  let url: URL;
  try {
    url = new URL(value, baseUrl);
  } catch {
    return undefined;
  }
  if (url.origin !== new URL(baseUrl).origin) return undefined;
  if (url.pathname.startsWith('//')) return undefined;
  if (/^\/sign-(in|out)(\/|$)/.test(url.pathname)) return undefined;
  return url.pathname + url.search;
}
