import { expect, test } from 'vitest';
import { startApp, type TestApp } from './support/app.js';
import { sendAssignedRequest } from './support/assign.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

/** A form a requester could send, with every field filled in correctly. */
const validForm = {
  name: 'Mari Maasikas',
  email: 'mari@example.com',
  topic: 'website',
  priority: 'major',
  description: 'Kodulehe üritustekalender ei avane.\nProovisin kahes brauseris.',
};

/** Sends the form from the requester's own browser and returns the link in the "Confirm your request" email. */
async function sendRequest(app: TestApp, form: Record<string, string> = validForm, path = '/request'): Promise<string> {
  await app.browser().post(path, form);
  return app.outbox.last().links[0]!;
}

test('opening the confirmation link confirms the request and shows the request page', async () => {
  const app = startApp();
  const link = await sendRequest(app);

  const page = await app.browser().get(link);
  const html = await page.text();

  expect(page.status).toBe(200);
  expect(html).toContain('<html lang="et">');
  expect(html).toContain('Mari Maasikas');
  expect(html).toContain('Veebileht');
  expect(html).toContain('Oluline');
  expect(html).toMatch(/Kodulehe üritustekalender ei avane\.\r?\nProovisin kahes brauseris\./);
  expect(html).toContain('Uus');
  expect(html).not.toContain('Kinnitamata');
  expect(html).not.toContain('mari@example.com');
});

test('the page records when the request was confirmed, not when it was sent', async () => {
  const app = startApp();
  const link = await sendRequest(app);

  app.clock.advance({ days: 2 });
  const html = await (await app.browser().get(link)).text();

  expect(html).toContain('Kinnitatud 16. detsember 2026');
});

test('opening the link again shows the page and changes nothing', async () => {
  const app = startApp();
  const link = await sendRequest(app);
  const requester = app.browser();

  const first = await (await requester.get(link)).text();
  app.clock.advance({ days: 3 });
  const again = await requester.get(link);
  const html = await again.text();

  expect(again.status).toBe(200);
  expect(html).toBe(first);
  expect(html).toContain('Kinnitatud 14. detsember 2026');
  expect(app.outbox.emails).toHaveLength(1);
});

test('the page needs no login and does not expire', async () => {
  const app = startApp();
  const link = await sendRequest(app);
  await app.browser().get(link);

  app.clock.advance({ days: 400 });
  const page = await app.browser().get(link);

  expect(page.status).toBe(200);
  expect(await page.text()).toContain('Mari Maasikas');
});

test('an unknown or malformed secret shows the same not-found page, and confirms nothing', async () => {
  const app = startApp();
  const link = await sendRequest(app);
  const secret = new URL(link).pathname.slice('/r/'.length);
  const visitor = app.browser();

  const wrong = `/r/${secret.slice(0, -1)}${secret.endsWith('A') ? 'B' : 'A'}`;
  const pages = [];
  for (const path of [wrong, '/r/short', '/r/%00', `/r/${'x'.repeat(43)}`, `/r/${secret}x`]) {
    const response = await visitor.get(path);
    // The language link names the page's own address; everything else must match.
    const html = (await response.text()).replace(/href="[^"]*\?lang=en"/, 'href="?lang=en"');
    pages.push({ status: response.status, html });
  }

  for (const page of pages) {
    expect(page.status).toBe(404);
    expect(page.html).toBe(pages[0]!.html);
    expect(page.html).not.toContain('Mari Maasikas');
  }
  expect(pages[0]!.html).toContain('Lehte ei leitud');

  // Wrong secrets confirmed nothing: the real link, opened later, confirms it then.
  app.clock.advance({ days: 2 });
  const html = await (await app.browser().get(link)).text();
  expect(html).toContain('Kinnitatud 16. detsember 2026');
});

test('the page is in the language the request was sent in', async () => {
  const app = startApp();
  const link = await sendRequest(app, { ...validForm, priority: 'urgent' }, '/request?lang=en');

  // A browser with no language cookie, as when the link is opened from the email.
  const html = await (await app.browser().get(link)).text();

  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Website');
  expect(html).toContain('Urgent');
  expect(html).toContain('New');
  expect(html).toContain('Confirmed 14 December 2026');
});

test('the request language wins over a remembered language, but the language links still work', async () => {
  const app = startApp();
  const link = await sendRequest(app);
  const requester = app.browser();
  await requester.get('/?lang=en');

  const remembered = await (await requester.get(link)).text();
  expect(remembered).toContain('<html lang="et">');

  const secretPath = new URL(link).pathname;
  expect(remembered).toContain(`href="${secretPath}?lang=en"`);
  const asked = await (await requester.get(`${secretPath}?lang=en`)).text();
  expect(asked).toContain('<html lang="en">');
  expect(asked).toContain('Website');
});

test('text that looks like HTML is shown as text, never run', async () => {
  const app = startApp();
  const link = await sendRequest(app, { ...validForm, name: '<script>alert(1)</script>', description: '<b>bold</b>' });

  const html = await (await app.browser().get(link)).text();

  expect(html).not.toContain('<script>alert(1)</script>');
  expect(html).not.toContain('<b>bold</b>');
  expect(html).toContain('&lt;script&gt;');
});

test('the page keeps its link private and loads nothing from outside the app', async () => {
  const app = startApp();
  const link = await sendRequest(app);
  const visitor = app.browser();

  for (const path of [link, '/r/unknown']) {
    const response = await visitor.get(path);
    const html = await response.text();
    expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1"');
    expect(html).not.toMatch(/(src|href|action)="(https?:)?\/\//);
  }

  const stylesheet = await (await visitor.get('/app.css')).text();
  expect(stylesheet).toContain('request-page.css');
});

test('the page never shows notes, not even the note saying why it is Done', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await signedInHandler(app, { displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  const link = app.outbox.to('mari@example.com')[0]!.links[0]!;

  await operator.post(`${path}/notes`, { note: 'Sisemine: liige on juhatuses.' });
  await operator.post(`${path}/status`, { status: 'done', note: 'Sisemine: dubleeritud pöördumine.' });
  const html = await (await app.browser().get(link)).text();

  expect(html).toContain('Tehtud');
  expect(html).not.toContain('Sisemine');
  expect(html).not.toContain('Märkus');
});
