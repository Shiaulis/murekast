import { expect, test } from 'vitest';
import { startApp } from './support/app.js';

test('the home page names the organisation, in Estonian by default', async () => {
  const { browser } = startApp({ settings: { organisationName: 'Näidisühing' } });

  const page = await browser().get('/');
  const html = await page.text();

  expect(page.status).toBe(200);
  expect(html).toContain('<html lang="et">');
  expect(html).toContain('Näidisühing');
  expect(html).toContain('Abi ja ideed');
  expect(html).toContain('Küsi abi, saada idee või tagasisidet.');
  expect(html).not.toContain('liikmed');
  expect(html).toContain('href="/request"');
  expect(html).toContain('href="/sign-in"');
});

test('the home page is in English on request, and stays so on the next page', async () => {
  const { browser } = startApp();
  const visitor = browser();

  const asked = await (await visitor.get('/?lang=en')).text();
  expect(asked).toContain('<html lang="en">');
  expect(asked).toContain('Help and ideas');
  expect(asked).toContain('Ask for help, or send an idea or feedback.');
  expect(asked).not.toContain('members');

  const next = await (await visitor.get('/')).text();
  expect(next).toContain('<html lang="en">');

  const back = await (await visitor.get('/?lang=et')).text();
  expect(back).toContain('<html lang="et">');
});

test('each visitor has their own language', async () => {
  const { browser } = startApp();
  await browser().get('/?lang=en');

  const other = await (await browser().get('/')).text();

  expect(other).toContain('<html lang="et">');
});

test('a language the deployment does not offer falls back to the default', async () => {
  const { browser } = startApp({ settings: { languages: ['et'], defaultLanguage: 'et' } });

  const unknown = await (await browser().get('/?lang=fi')).text();
  const notOffered = await (await browser().get('/?lang=en')).text();

  expect(unknown).toContain('<html lang="et">');
  expect(notOffered).toContain('<html lang="et">');
  expect(notOffered).not.toContain('?lang=');
});

test('the page offers the other language as a link', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/')).text();

  expect(html).toContain('href="/?lang=en"');
  expect(html).not.toContain('href="/?lang=et"');
});

test('the page is ready for a phone and loads nothing from outside the app', async () => {
  const { browser } = startApp();
  const visitor = browser();

  const html = await (await visitor.get('/')).text();
  expect(html).toMatch(/^<!DOCTYPE html>/i);
  expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1"');
  expect(html).not.toMatch(/(src|href)="(https?:)?\/\//);

  const stylesheet = await visitor.get('/app.css');
  expect(stylesheet.status).toBe(200);
  expect(stylesheet.headers.get('Content-Type')).toContain('text/css');
  expect(await stylesheet.text()).not.toMatch(/@import|url\(/);
});

test('the home page explains how a request goes, in both languages', async () => {
  const { browser } = startApp();

  const et = await (await browser().get('/')).text();
  const en = await (await browser().get('/?lang=en')).text();

  expect(et).toContain('Kuidas see käib');
  expect(et).toContain('Kinnita oma e-post');
  expect(en).toContain('How it works');
  expect(en).toContain('Confirm your email');
  expect(en).toContain('Every email has a link to your request page.');
});

test('staff sign-in sits in the footer, apart from the language switcher', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/?lang=en')).text();
  const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
  const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'));

  expect(header).not.toContain('href="/sign-in"');
  expect(footer).toContain('<a href="/sign-in">Staff sign-in</a>');
});

test('the language switcher shows short codes and keeps the full names for screen readers', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/')).text();
  const switcher = html.slice(html.indexOf('class="languages"'), html.indexOf('</nav>'));

  expect(switcher).toContain('>ET<');
  expect(switcher).toContain('>EN<');
  expect(switcher).toContain('Eesti');
  expect(switcher).toContain('English');
});

test('other public pages have no staff footer', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/request')).text();

  expect(html).not.toContain('<footer');
});

test('the health check answers when the database is reachable', async () => {
  const { browser } = startApp();

  const response = await browser().get('/healthz');

  expect(response.status).toBe(200);
  expect(await response.text()).toBe('ok');
});
