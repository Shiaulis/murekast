import { expect, test } from 'vitest';
import { startApp, type TestApp } from './support/app.js';
import { createOperator } from './support/staff.js';

const olev = 'operator.olev@example.com';

/** The value of the hidden email field in the page's "Send again" form. */
function sendAgainEmail(html: string): string | undefined {
  return /<input type="hidden" name="email" value="([^"]*)"/.exec(html)?.[1];
}

async function askForLink(app: TestApp, email: string): Promise<string> {
  await app.browser().post('/sign-in', { email });
  return app.outbox.to(email).at(-1)!.links[0]!;
}

test('the sign-in page says it is for staff and sends a requester to the request form', async () => {
  const app = startApp();

  const et = await (await app.browser().get('/sign-in')).text();
  const en = await (await app.browser().get('/sign-in?lang=en')).text();

  expect(et).toContain('Sisselogimine töötajatele');
  expect(et).toContain('Operaatoritele ja käsitlejatele.');
  expect(et).toContain('href="/request"');
  expect(en).toContain('Staff sign-in');
  expect(en).toContain('For operators and handlers.');
  expect(en).toContain('You don&#39;t need an account.');
  expect(en).toContain('href="/request"');
  expect(en).toContain('Send sign-in link');
});

test('"check your email" shows the address typed, tidied, and a way to use another', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });

  const page = await (await app.browser().post('/sign-in?lang=en', { email: `  ${olev.toUpperCase()} ` })).text();

  expect(page).toContain('Check your email');
  expect(page).toContain(`<strong>${olev}</strong>`);
  expect(page).toContain('Use another address');
  expect(page).toContain('href="/sign-in"');
});

test('"send again" on the check-your-email page sends another link to the same address', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const operator = app.browser();

  const first = await (await operator.post('/sign-in?lang=en', { email: olev })).text();
  const again = sendAgainEmail(first);
  expect(again).toBe(olev);
  expect(first).toContain('Send again');

  await operator.post('/sign-in', { email: again! });

  expect(app.outbox.to(olev)).toHaveLength(2);
});

test('the page opened from the email says how long the session lasts', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const link = await askForLink(app, olev);

  const page = await (await app.browser().get(`${link}?lang=en`)).text();

  expect(page).toContain('You stay signed in for 30 days.');
});

test('a dead link offers a new one', async () => {
  const app = startApp();

  const page = await app.browser().get('/sign-in/link/made-up?lang=en');
  const html = await page.text();

  expect(page.status).toBe(400);
  expect(html).toContain('This link no longer works');
  expect(html).toContain('Ask for a new link');
  expect(html).toContain('href="/sign-in"');
});

test('the sign-in email has a button like every other email', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  await askForLink(app, olev);

  const email = app.outbox.to(olev).at(-1)!;

  expect(email.html).toMatch(/<a href="[^"]*\/sign-in\/link\/[^"]*" style="display:inline-block;[^"]*"/);
});
