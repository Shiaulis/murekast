import { expect, test } from 'vitest';
import type { Browser, TestApp } from './support/app.js';
import { fromOwnPage, startApp } from './support/app.js';
import { createOperator, signedInHandler, signedInOperator, signIn } from './support/staff.js';

const olev = 'operator.olev@example.com';
const hele = 'handler.hele@example.com';

/** Creates an account on the page and returns the address of its own page. */
async function create(
  operator: Browser,
  fields: { email: string; displayName: string; role: 'operator' | 'handler'; language?: string },
): Promise<string> {
  const page = await operator.post('/staff/accounts', { language: 'et', ...fields });
  expect(page.status).toBe(200);
  expect(operator.location).toMatch(/^\/staff\/accounts\/\d+$/);
  return operator.location;
}

/** Asks for a link and returns it from the email it sent, if one came. */
async function askForLink(app: TestApp, email: string): Promise<string | undefined> {
  const before = app.outbox.to(email).length;
  await app.browser().post('/sign-in', { email });
  return app.outbox.to(email).slice(before)[0]?.links[0];
}

async function rawSignIn(app: TestApp, email: string): Promise<string> {
  const link = (await askForLink(app, email))!;
  const response = await app.app.request(link, { method: 'POST', headers: fromOwnPage(app) });
  return response.headers.getSetCookie().find((line) => line.startsWith('session='))!.split(';')[0]!;
}

/** The address of an account's own page, found by its name on the account list. */
async function pageOf(operator: Browser, name: string): Promise<string> {
  const list = await (await operator.get('/staff/accounts')).text();
  const found = new RegExp(`href="(/staff/accounts/\\d+)">${name}<`).exec(list);
  if (!found) throw new Error(`${name} is not on the account list`);
  return found[1]!;
}

async function staffPageWith(app: TestApp, cookie: string): Promise<number> {
  return (await app.app.request(`${app.settings.baseUrl}/staff`, { headers: { Cookie: cookie } })).status;
}

test('an operator creates a handler, who then signs in with the usual link', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const emailsBefore = app.outbox.emails.length;

  await create(operator, { email: ' Handler.Hele@Example.com ', displayName: 'Hele Handler', role: 'handler' });

  expect(app.outbox.emails).toHaveLength(emailsBefore);
  const list = await (await operator.get('/staff/accounts')).text();
  expect(list).toContain('Hele Handler');
  expect(list).toContain(hele);

  const handler = app.browser();
  await signIn(app, handler, hele);
  const profile = await (await handler.get('/staff/profile')).text();
  expect(profile).toContain('value="Hele Handler"');
});

test('a new account gets the language the operator chose, for its pages and its emails', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });

  await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler', language: 'en' });

  const handler = app.browser();
  await signIn(app, handler, hele);
  expect(app.outbox.to(hele)[0]!.language).toBe('en');
  expect(await (await handler.get('/staff/profile')).text()).toContain('<html lang="en">');
});

test('an operator can create another operator', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });

  await create(operator, { email: 'operator.ott@example.com', displayName: 'Ott Operaator', role: 'operator' });

  const ott = app.browser();
  await signIn(app, ott, 'operator.ott@example.com');
  expect((await ott.get('/staff/accounts')).status).toBe(200);
});

test('a new account needs a valid email, a name and a role', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev, language: 'en' });

  const page = await operator.post('/staff/accounts', { email: 'not an address', displayName: ' ', role: 'boss' });

  expect(page.status).toBe(422);
  const html = await page.text();
  expect(html).toContain('Enter a valid email address.');
  expect(html).toContain('Enter a name.');
  expect(html).toContain('Choose a role.');
  expect(html).toContain('value="not an address"');
  expect(await (await operator.get('/staff/accounts')).text()).not.toContain('not an address');
});

test('a new account cannot take an email another account has, whatever its case', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev, language: 'en' });
  await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });

  const page = await operator.post('/staff/accounts', {
    email: 'HANDLER.hele@example.com',
    displayName: 'Another Hele',
    role: 'handler',
    language: 'et',
  });

  expect(page.status).toBe(422);
  expect(await page.text()).toContain('There is already an account with this email');
  expect(await (await operator.get('/staff/accounts')).text()).not.toContain('Another Hele');
});

test('an operator changes a handler into an operator and back', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });
  const handler = app.browser();
  await signIn(app, handler, hele);
  expect((await handler.get('/staff/accounts')).status).toBe(403);

  await operator.post(helePage, { email: hele, role: 'operator' });
  expect((await handler.get('/staff/accounts')).status).toBe(200);

  await operator.post(helePage, { email: hele, role: 'handler' });
  expect((await handler.get('/staff/accounts')).status).toBe(403);
});

test("an operator changes someone's sign-in email: the new one gets links, the old one no longer does", async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });

  await operator.post(helePage, { email: ' Hele.Uus@Example.com', role: 'handler' });

  expect(await askForLink(app, hele)).toBeUndefined();
  const handler = app.browser();
  await signIn(app, handler, 'hele.uus@example.com');
  expect(await (await handler.get('/staff/profile')).text()).toContain('value="Hele Handler"');
});

test('an operator changes their own sign-in email and stays signed in', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const ownPage = await pageOf(operator, 'Olev Operaator');

  await operator.post(ownPage, { email: 'olev.uus@example.com', role: 'operator' });

  expect(await (await operator.get('/staff/profile')).text()).toContain('olev.uus@example.com');
  expect(await askForLink(app, olev)).toBeUndefined();
  expect(await askForLink(app, 'olev.uus@example.com')).toBeDefined();
});

test("a sign-in email cannot be changed to one another account has", async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev, language: 'en' });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });

  const page = await operator.post(helePage, { email: 'Operator.Olev@example.com', role: 'handler' });

  expect(page.status).toBe(422);
  expect(await page.text()).toContain('There is already an account with this email');
  expect(await askForLink(app, hele)).toBeDefined();
});

test('a handler cannot open account management or change anything there', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });
  const olevPage = await pageOf(operator, 'Olev Operaator');
  const handler = app.browser();
  await signIn(app, handler, hele);

  const attempts = [
    await handler.get('/staff/accounts'),
    await handler.get(helePage),
    await handler.post('/staff/accounts', { email: 'mallory@example.com', displayName: 'Mallory', role: 'operator', language: 'et' }),
    await handler.post(helePage, { email: 'hele.uus@example.com', role: 'operator' }),
    await handler.post(`${olevPage}/deactivate`),
  ];

  expect(attempts.map((page) => page.status)).toEqual([403, 403, 403, 403, 403]);
  const list = await (await operator.get('/staff/accounts')).text();
  expect(list).not.toContain('Mallory');
  expect(list).not.toContain('hele.uus@example.com');
  expect(await askForLink(app, olev)).toBeDefined();
  expect((await handler.get('/staff/accounts')).status).toBe(403);
});

test('account management sends anyone without a session to the sign-in page', async () => {
  const app = startApp();
  const visitor = app.browser();

  await visitor.get('/staff/accounts');
  expect(visitor.location).toBe('/sign-in');
  const posted = await app.app.request(`${app.settings.baseUrl}/staff/accounts`, { method: 'POST', headers: fromOwnPage(app) });
  expect(posted.status).toBe(303);
});

test('a page for an account that does not exist is not found', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  expect((await operator.get('/staff/accounts/999')).status).toBe(404);
  expect((await operator.get('/staff/accounts/nonsense')).status).toBe(404);
  expect((await operator.post('/staff/accounts/999', { email: hele, role: 'handler' })).status).toBe(404);
  expect((await operator.post('/staff/accounts/999/deactivate')).status).toBe(404);
});

test('a deactivated account cannot ask for a sign-in link', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });

  await operator.post(`${helePage}/deactivate`);

  const asked = await app.browser().post('/sign-in', { email: hele });
  expect(await asked.text()).toContain('Vaata oma e-posti');
  expect(app.outbox.to(hele)).toHaveLength(0);
});

test('a link sent before the account was deactivated no longer works', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });
  const link = (await askForLink(app, hele))!;

  await operator.post(`${helePage}/deactivate`);

  const handler = app.browser();
  expect((await handler.get(link)).status).toBe(400);
  expect((await handler.post(link)).status).toBe(400);
  await handler.get('/staff');
  expect(handler.location).toBe('/sign-in');
});

test('deactivating an account ends every session it has at once', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });
  const phone = app.browser();
  await signIn(app, phone, hele);
  const laptopCookie = await rawSignIn(app, hele);
  expect(await staffPageWith(app, laptopCookie)).toBe(200);

  await operator.post(`${helePage}/deactivate`);

  await phone.get('/staff');
  expect(phone.location).toBe('/sign-in');
  expect(await staffPageWith(app, laptopCookie)).toBe(303);
});

test("a deactivated account's name stays readable, marked as deactivated", async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev, language: 'en' });
  const helePage = await create(operator, { email: hele, displayName: 'Hele Handler', role: 'handler' });

  const done = await operator.post(`${helePage}/deactivate`);

  expect(operator.location).toBe(helePage);
  const page = await done.text();
  expect(page).toContain('Hele Handler');
  expect(page).toContain('Deactivated');
  expect(page).not.toContain('action="' + helePage + '/deactivate"');
  const list = await (await operator.get('/staff/accounts')).text();
  expect(list).toContain('Hele Handler');
  expect(list).toContain('Deactivated');
});

test('the last active operator cannot be deactivated or made a handler', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev, language: 'en' });
  const ownPage = await pageOf(operator, 'Olev Operaator');

  const demoted = await operator.post(ownPage, { email: olev, role: 'handler' });
  expect(demoted.status).toBe(422);
  expect(await demoted.text()).toContain('the last active operator');

  const deactivated = await operator.post(`${ownPage}/deactivate`);
  expect(deactivated.status).toBe(422);
  expect(await deactivated.text()).toContain('the last active operator');

  expect((await operator.get('/staff/accounts')).status).toBe(200);
});

test('a deactivated operator does not count as one who is left', async () => {
  const app = startApp();
  const olevBrowser = await signedInOperator(app, { email: olev, language: 'en' });
  const ottPage = await create(olevBrowser, {
    email: 'operator.ott@example.com',
    displayName: 'Ott Operaator',
    role: 'operator',
  });
  const olevPage = await pageOf(olevBrowser, 'Olev Operaator');

  await olevBrowser.post(`${ottPage}/deactivate`);
  const refused = await olevBrowser.post(olevPage, { email: olev, role: 'handler' });

  expect(refused.status).toBe(422);
});

test('with two operators, one can step down to handler and the other can deactivate them', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const olevBrowser = app.browser();
  await signIn(app, olevBrowser, olev);
  const ottPage = await create(olevBrowser, {
    email: 'operator.ott@example.com',
    displayName: 'Ott Operaator',
    role: 'operator',
  });
  const ott = app.browser();
  await signIn(app, ott, 'operator.ott@example.com');
  const olevPage = await pageOf(ott, 'Olev Operaator');

  await olevBrowser.post(olevPage, { email: olev, role: 'handler' });
  expect(olevBrowser.location).toBe('/staff');
  expect((await olevBrowser.get('/staff/accounts')).status).toBe(403);

  await ott.post(`${olevPage}/deactivate`);
  await olevBrowser.get('/staff');
  expect(olevBrowser.location).toBe('/sign-in');
  expect(await (await ott.get('/staff/accounts')).text()).toContain('Olev Operaator');
  expect(ottPage).not.toBe(olevPage);
});

test('an operator who is not the last one can deactivate themselves, and is signed out', async () => {
  const app = startApp();
  const olevBrowser = await signedInOperator(app, { email: olev });
  await create(olevBrowser, { email: 'operator.ott@example.com', displayName: 'Ott Operaator', role: 'operator' });

  await olevBrowser.post(`${await pageOf(olevBrowser, 'Olev Operaator')}/deactivate`);

  expect(olevBrowser.location).toBe('/sign-in');
  expect(await askForLink(app, olev)).toBeUndefined();
});

test('the staff page links an operator to account management, and a handler not', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app);

  expect(await (await operator.get('/staff')).text()).toContain('href="/staff/accounts"');
  expect(await (await handler.get('/staff')).text()).not.toContain('href="/staff/accounts"');
});

test('the test helpers still create handlers after the test operator has signed out or the clock has moved on', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { email: olev });
  await operator.post('/sign-out');

  expect((await (await signedInHandler(app, { email: hele })).get('/staff/profile')).status).toBe(200);
  app.clock.advance({ days: 40 });
  const later = await signedInHandler(app, { email: 'handler.hugo@example.com', displayName: 'Hugo Handler' });
  expect(await (await later.get('/staff/profile')).text()).toContain('Hugo Handler');
});
