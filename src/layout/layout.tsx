import type { Context } from 'hono';
import { html } from 'hono/html';
import type { Child } from 'hono/jsx';
import type { AppEnv } from '../app.js';
import { StaffMenu, staffAccount } from './staff-menu.js';
import { languageNames, text } from './text.js';

/**
 * The frame of every page, public and staff: the organisation's name, the
 * language switcher and the stylesheet. Works at phone width. A page that
 * passes `footer` gets it in a footer below the page (the home page puts the
 * staff sign-in link there, away from the language switcher).
 *
 *   return c.html(<Layout c={c} title={t.title}>...</Layout>);
 */
/** The `c` of any page: public ones (`AppEnv`) and staff ones, which carry more on `c.var`. */
type PageContext = Pick<Context<AppEnv>, 'var'> & { req: Pick<Context['req'], 'url'> };

export function Layout(props: { c: PageContext; title: string; children?: Child; footer?: Child }) {
  const { settings, lang } = props.c.var;
  const t = text[lang];
  // The path as the browser sent it, still escaped: `c.req.path` is decoded,
  // so `/r/%00` would put a NUL character into the link.
  const thisPage = new URL(props.c.req.url).pathname;
  const account = staffAccount(props.c);
  return html`<!DOCTYPE html>${(
    <html lang={lang}>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>
          {props.title} · {settings.organisationName}
        </title>
        <link rel="stylesheet" href="/app.css" />
      </head>
      <body>
        <header class="site-header">
          {/* Signed-in staff go back to their own start page, not to the public one. */}
          <a class="site-name" href={account ? '/staff' : '/'}>
            {settings.organisationName}
          </a>
          {/* On staff pages the language is the account's own, set on the profile. */}
          {account && <StaffMenu account={account} lang={lang} />}
          {settings.languages.length > 1 && !account && (
            <nav class="languages" aria-label={t.chooseLanguage}>
              {/* Short codes on screen; screen readers hear the language's own name. */}
              {settings.languages.map((language) =>
                language === lang ? (
                  <span aria-current="true" lang={language}>
                    <span aria-hidden="true">{language.toUpperCase()}</span>
                    <span class="visually-hidden">{languageNames[language]}</span>
                  </span>
                ) : (
                  <a href={`${thisPage}?lang=${language}`} lang={language}>
                    <span aria-hidden="true">{language.toUpperCase()}</span>
                    <span class="visually-hidden">{languageNames[language]}</span>
                  </a>
                ),
              )}
            </nav>
          )}
        </header>
        <main>{props.children}</main>
        {props.footer && <footer class="site-footer">{props.footer}</footer>}
      </body>
    </html>
  )}`;
}
