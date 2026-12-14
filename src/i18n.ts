import type { MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { AppEnv } from './app.js';

/** The languages the code has text for. Settings pick which ones a deployment offers. */
export const allLanguages = ['et', 'en'] as const;
export type Language = (typeof allLanguages)[number];

export function isLanguage(value: unknown): value is Language {
  return allLanguages.includes(value as Language);
}

/**
 * The text of one area, in every language. Each area keeps its own file
 * (for example `src/home/text.ts`), so two tickets never edit the same one.
 * English is checked against Estonian: a missing or extra key in either
 * fails type-checking. Text with a value in it is a function.
 *
 *   export const text = defineText({
 *     et: { title: 'Tere', days: (n: number) => `${n} päeva` },
 *     en: { title: 'Hello', days: (n: number) => `${n} days` },
 *   });
 *
 * In a route: `const t = text[c.var.lang]`.
 */
export function defineText<T extends Record<string, unknown>>(
  text: { et: T } & Record<Language, NoInfer<T>>,
): Record<Language, T> {
  return text;
}

const languageCookie = 'lang';
const oneYear = 60 * 60 * 24 * 365;

/**
 * Sets `c.var.lang` for every page. In order: `?lang=` in the address (also
 * remembered in a cookie), the cookie, then the deployment's default
 * language. A page that knows better (the language a request was sent in,
 * an account's language) calls `c.set('lang', ...)` itself.
 */
export function chooseLanguage(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const offered = c.var.settings.languages;
    const asked = c.req.query('lang');
    const remembered = getCookie(c, languageCookie);

    if (isLanguage(asked) && offered.includes(asked)) {
      setCookie(c, languageCookie, asked, { path: '/', maxAge: oneYear, sameSite: 'Lax' });
      c.set('lang', asked);
    } else if (isLanguage(remembered) && offered.includes(remembered)) {
      c.set('lang', remembered);
    } else {
      c.set('lang', c.var.settings.defaultLanguage);
    }
    await next();
  };
}
