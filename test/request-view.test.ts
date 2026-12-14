import { expect, test } from 'vitest';
import { startApp, type TestApp } from './support/app.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { createOperator, signedInHandler, signedInOperator, signIn } from './support/staff.js';

/** The address of the newest request, from the operator email about it. */
function newestRequestPath(app: TestApp, operatorEmail = 'operator.olev@example.com'): string {
  return new URL(app.outbox.to(operatorEmail).at(-1)!.links[0]!).pathname;
}

test('an operator sees everything the requester sent', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, {
    name: 'Mari Maasikas',
    email: 'mari@example.com',
    topic: 'email-accounts',
    priority: 'urgent',
    description: 'Ei saa e-posti kätte.\nAlates eilsest.',
  });

  const page = await operator.get(newestRequestPath(app));
  const html = await page.text();

  expect(page.status).toBe(200);
  expect(html).toContain('<html lang="et">');
  expect(html).toContain('Mari Maasikas');
  expect(html).toContain('mari@example.com');
  expect(html).toContain('E-post ja kontod');
  expect(html).toContain('Kiire');
  expect(html).toMatch(/Ei saa e-posti kätte\.\r?\nAlates eilsest\./);
  expect(html).toContain('Uus');
  expect(html).toContain('Saadetud 14. detsember 2026');
  expect(html).toContain('Kinnitatud 14. detsember 2026');
});

test('an operator can open an Unconfirmed request too', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  // Confirm one request to learn its address; the next one is Unconfirmed and comes right after it.
  await sendConfirmedRequest(app, { name: 'Esimene Eha' });
  const firstId = Number(newestRequestPath(app).split('/').at(-1));
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });

  const html = await (await operator.get(`/requests/${firstId + 1}`)).text();

  expect(html).toContain('Ootav Olga');
  expect(html).toContain('Kinnitamata');
});

test('the view is in the operator’s language, whatever the request’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { language: 'en' });
  await app.browser().get(await sendRequest(app, { topic: 'software', priority: 'minor' }));

  const html = await (await operator.get(newestRequestPath(app))).text();

  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Software');
  expect(html).toContain('Normal');
  expect(html).toContain('Sent 14 December 2026');
});

test('text that looks like HTML is shown as text, never run', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { name: '<script>alert(1)</script>', description: '<b>bold</b>' });

  const html = await (await operator.get(newestRequestPath(app))).text();

  expect(html).not.toContain('<script>alert(1)</script>');
  expect(html).not.toContain('<b>bold</b>');
  expect(html).toContain('&lt;script&gt;');
});

test('an address that is not a request shows a not-found page', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app);

  for (const path of ['/requests/abc', '/requests/0', '/requests/999999', `/requests/${'9'.repeat(25)}`, '/requests/%00', '/requests/1.5']) {
    const page = await operator.get(path);
    expect(page.status, path).toBe(404);
    expect(await page.text()).not.toContain('Mari Maasikas');
  }
});

test('a handler cannot open a New request', async () => {
  const app = startApp();
  await createOperator(app);
  const handler = await signedInHandler(app);
  await sendConfirmedRequest(app);

  const page = await handler.get(newestRequestPath(app));

  expect(page.status).toBe(404);
  expect(await page.text()).not.toContain('Mari Maasikas');
});

test('someone not signed in is sent to sign in', async () => {
  const app = startApp();
  await createOperator(app);
  await sendConfirmedRequest(app);
  const visitor = app.browser();

  await visitor.get(newestRequestPath(app));

  expect(visitor.location).toBe('/sign-in');
});

test('a second operator sees the same request', async () => {
  const app = startApp();
  await createOperator(app);
  const other = await createOperator(app, { email: 'oskar@example.com' });
  const browser = app.browser();
  await signIn(app, browser, other.email);
  await sendConfirmedRequest(app);

  const html = await (await browser.get(newestRequestPath(app))).text();

  expect(html).toContain('Mari Maasikas');
});
