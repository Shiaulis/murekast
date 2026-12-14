import { expect, test } from 'vitest';
import { startApp } from './support/app.js';

/** The address of the language link on a page, as the browser would follow it. */
function languageLink(html: string): string | undefined {
  return html.match(/href="([^"]*)\?lang=en"/)?.[1];
}

test('the language link names the page as it was asked for, never a decoded control character', async () => {
  const app = startApp();

  const html = await (await app.browser().get('/r/%00')).text();

  expect(html).not.toContain('\0');
  expect(languageLink(html)).toBe('/r/%00');
});

test('the language link keeps every escaped character as it was, without escaping it twice', async () => {
  const app = startApp();

  for (const path of ['/r/a%2Fb', '/r/100%25', '/r/%C3%A4', '/r/ä']) {
    const html = await (await app.browser().get(path)).text();
    const link = languageLink(html);
    expect(link).toBe(new URL(path, app.settings.baseUrl).pathname);
  }
});
