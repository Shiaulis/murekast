import { expect, test } from 'vitest';
import { requireOperator, requireStaff, type StaffEnv } from '../src/accounts/guard.js';
import { fromOwnPage, startApp, type TestApp } from './support/app.js';
import { testDatabase } from './support/database.js';
import { sendConfirmedRequest } from './support/requests.js';
import {
  createHandler,
  createOperator,
  signedInHandler,
  signedInOperator,
  signIn,
} from './support/staff.js';

const olev = 'operator.olev@example.com';

/** Asks for a link and returns it from the newest email to that address. */
async function askForLink(app: TestApp, email: string): Promise<string> {
  await app.browser().post('/sign-in', { email });
  return app.outbox.to(email).at(-1)!.links[0]!;
}

/**
 * Signs in without a Browser, so the test holds the raw cookie the server
 * set and can send it again after the server should have forgotten it.
 */
async function rawSignIn(app: TestApp, email: string): Promise<{ setCookie: string; cookie: string }> {
  const link = await askForLink(app, email);
  const response = await app.app.request(link, { method: 'POST', headers: fromOwnPage(app) });
  const setCookie = response.headers.getSetCookie().find((line) => line.startsWith('session='))!;
  return { setCookie, cookie: setCookie.split(';')[0]! };
}

async function staffPageWith(app: TestApp, cookie: string): Promise<Response> {
  return await app.app.request(`${app.settings.baseUrl}/staff`, { headers: { Cookie: cookie } });
}

test('an operator created by the setup step signs in with the link from their email', async () => {
  const app = startApp();
  await createOperator(app, { email: olev, displayName: 'Olev Operaator' });
  const operator = app.browser();

  const asked = await operator.post('/sign-in', { email: olev });
  expect(await asked.text()).toContain('Vaata oma e-posti');

  const email = app.outbox.last();
  expect(email.to).toBe(olev);
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.links[0]).toMatch(/^https:\/\/murekast\.example\.com\/sign-in\/link\//);

  const opened = await operator.get(email.links[0]!);
  expect(opened.status).toBe(200);
  const signedIn = await operator.post(email.links[0]!);

  expect(operator.location).toBe('/staff');
  expect(await signedIn.text()).toContain('Olev Operaator');
});

test('the sign-in email is in the language of the account, not of the page, and has no priority', async () => {
  const app = startApp();
  await createOperator(app, { email: olev, language: 'et' });
  await createHandler(app, { email: 'handler.hele@example.com', language: 'en' });

  await app.browser().post('/sign-in?lang=en', { email: olev });
  await app.browser().post('/sign-in', { email: 'handler.hele@example.com' });

  const [toOperator] = app.outbox.to(olev);
  const [toHandler] = app.outbox.to('handler.hele@example.com');
  expect(toOperator!.language).toBe('et');
  expect(toOperator!.subject).toBe('Sisselogimislink: Näidisühing');
  expect(toOperator!.text).toContain('15 minutit');
  expect(toHandler!.language).toBe('en');
  expect(toHandler!.subject).toBe('Sign-in link: Näidisühing');
  expect(toHandler!.text).toContain('15 minutes');
});

test('an unknown email gets the same page and no email', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });

  const known = await app.browser().post('/sign-in', { email: olev });
  const unknown = await app.browser().post('/sign-in', { email: 'nobody@example.com' });

  // The page repeats the address typed, and differs in nothing else.
  expect(unknown.status).toBe(known.status);
  expect((await unknown.text()).replaceAll('nobody@example.com', 'ADDRESS')).toBe(
    (await known.text()).replaceAll(olev, 'ADDRESS'),
  );
  expect(app.outbox.emails).toHaveLength(1);
  expect(app.outbox.to('nobody@example.com')).toHaveLength(0);
});

test('the email is matched whatever its case or surrounding spaces', async () => {
  const app = startApp();
  await createOperator(app, { email: 'Operator.Olev@Example.com' });

  await app.browser().post('/sign-in', { email: '  OPERATOR.olev@example.COM ' });

  expect(app.outbox.to(olev)).toHaveLength(1);
});

test('something that is not an email address is asked for again', async () => {
  const app = startApp();

  const page = await app.browser().post('/sign-in?lang=en', { email: 'not an address' });

  expect(page.status).toBe(422);
  expect(await page.text()).toContain('Enter a valid email address');
  expect(app.outbox.emails).toHaveLength(0);
});

test('the link expires after 15 minutes', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const link = await askForLink(app, olev);
  const operator = app.browser();

  app.clock.advance({ minutes: 15, seconds: 1 });
  const opened = await operator.get(link);
  const pressed = await operator.post(link);

  expect(opened.status).toBe(400);
  expect(await opened.text()).toContain('See link ei kehti enam');
  expect(pressed.status).toBe(400);
  await operator.get('/staff');
  expect(operator.location).toBe('/sign-in');
});

test('the link still works just before 15 minutes have passed', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const link = await askForLink(app, olev);
  const operator = app.browser();

  app.clock.advance({ minutes: 14, seconds: 59 });
  await operator.post(link);

  expect(operator.location).toBe('/staff');
});

test('the link works only once', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const link = await askForLink(app, olev);

  await app.browser().post(link);
  const second = app.browser();
  const again = await second.post(link);

  expect(again.status).toBe(400);
  expect(await again.text()).toContain('See link ei kehti enam');
  await second.get('/staff');
  expect(second.location).toBe('/sign-in');
});

test('pressing the button twice at the same moment signs in once', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const link = await askForLink(app, olev);

  const responses = await Promise.all([
    app.app.request(link, { method: 'POST', headers: fromOwnPage(app) }),
    app.app.request(link, { method: 'POST', headers: fromOwnPage(app) }),
  ]);

  expect(responses.map((response) => response.status).sort()).toEqual([303, 400]);
});

test('opening the link does not use it up, so a mail scanner cannot burn it', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const link = await askForLink(app, olev);

  const scanner = app.browser();
  await scanner.get(link);
  await scanner.get('/staff');
  expect(scanner.location).toBe('/sign-in');

  const operator = app.browser();
  await operator.get(link);
  await operator.post(link);
  expect(operator.location).toBe('/staff');
});

test('a made-up link does not sign anyone in', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const visitor = app.browser();

  const page = await visitor.post('/sign-in/link/made-up');

  expect(page.status).toBe(400);
  await visitor.get('/staff');
  expect(visitor.location).toBe('/sign-in');
});

test('at most five sign-in emails go to one account within 15 minutes', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });

  for (let i = 0; i < 7; i++) await app.browser().post('/sign-in', { email: olev });
  expect(app.outbox.to(olev)).toHaveLength(5);

  app.clock.advance({ minutes: 16 });
  await app.browser().post('/sign-in', { email: olev });
  expect(app.outbox.to(olev)).toHaveLength(6);
});

test('the session lasts 30 days on that device', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  app.clock.advance({ days: 29, hours: 23 });
  await operator.get('/staff');
  expect(operator.location).toBe('/staff');

  app.clock.advance({ hours: 2 });
  await operator.get('/staff');
  expect(operator.location).toBe('/sign-in');
});

test('the server itself forgets the session after 30 days, whatever the browser keeps', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const { cookie, setCookie } = await rawSignIn(app, olev);
  expect(setCookie).toContain(`Max-Age=${30 * 24 * 60 * 60}`);

  app.clock.advance({ days: 29 });
  expect((await staffPageWith(app, cookie)).status).toBe(200);

  app.clock.advance({ days: 1, seconds: 1 });
  expect((await staffPageWith(app, cookie)).status).toBe(303);
});

test('signing in on one device does not sign in another', async () => {
  const app = startApp();
  await signedInOperator(app);

  const other = app.browser();
  await other.get('/staff');

  expect(other.location).toBe('/sign-in');
});

test('signing out ends the session, on the server too', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const { cookie } = await rawSignIn(app, olev);
  expect((await staffPageWith(app, cookie)).status).toBe(200);

  const signedOut = await app.app.request(`${app.settings.baseUrl}/sign-out`, {
    method: 'POST',
    headers: { ...fromOwnPage(app), Cookie: cookie },
  });

  expect(signedOut.status).toBe(303);
  expect(signedOut.headers.getSetCookie().join()).toMatch(/session=;.*Max-Age=0/);
  expect((await staffPageWith(app, cookie)).status).toBe(303);
});

test('signing out in the browser leads back to the sign-in page, and only that device is signed out', async () => {
  const app = startApp();
  const phone = await signedInOperator(app, { email: olev });
  const laptop = app.browser();
  await signIn(app, laptop, olev);

  await phone.post('/sign-out');
  expect(phone.location).toBe('/sign-in');
  await phone.get('/staff');
  expect(phone.location).toBe('/sign-in');

  await laptop.get('/staff');
  expect(laptop.location).toBe('/staff');
});

test('signing out is not possible with a plain link', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  const response = await operator.get('/sign-out');

  expect(response.status).toBe(404);
  await operator.get('/staff');
  expect(operator.location).toBe('/staff');
});

test('the session cookie is HttpOnly, SameSite=Lax and Secure when the app is on https', async () => {
  const app = startApp({ settings: { baseUrl: 'https://murekast.example.com' } });
  await createOperator(app, { email: olev });

  const { setCookie } = await rawSignIn(app, olev);

  expect(setCookie).toContain('HttpOnly');
  expect(setCookie).toContain('SameSite=Lax');
  expect(setCookie).toContain('Secure');
  expect(setCookie).toContain('Path=/');
});

test('the session cookie is not Secure when the app runs on plain http, as on a laptop', async () => {
  const app = startApp({ settings: { baseUrl: 'http://localhost:3000' } });
  await createOperator(app, { email: olev });

  const { setCookie } = await rawSignIn(app, olev);

  expect(setCookie).toContain('HttpOnly');
  expect(setCookie).not.toContain('Secure');
});

test('a staff page sends anyone without a session to the sign-in page', async () => {
  const app = startApp();
  const visitor = app.browser();

  const page = await visitor.get('/staff');

  expect(visitor.location).toBe('/sign-in');
  expect(await page.text()).not.toContain('Logi välja');
  const raw = await app.app.request(`${app.settings.baseUrl}/staff`);
  expect(raw.status).toBe(303);
  const madeUp = await staffPageWith(app, 'session=made-up');
  expect(madeUp.status).toBe(303);
});

test('a staff page is shown in the language of the account', async () => {
  const app = startApp();
  const handler = await signedInHandler(app, { language: 'en', displayName: 'Hele Handler' });

  const html = await (await handler.get('/staff')).text();

  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Hele Handler');
  expect(html).toContain('Sign out');
});

test('someone already signed in is taken past the sign-in page', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  await operator.get('/sign-in');

  expect(operator.location).toBe('/staff');
});

test('a second operator cannot be created with an email that is already taken', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });

  await expect(createOperator(app, { email: 'Operator.Olev@example.com' })).rejects.toThrow(/already/);
});

test('the setup step refuses a language the deployment does not offer', async () => {
  const app = startApp({ settings: { languages: ['et'], defaultLanguage: 'et' } });

  await expect(createOperator(app, { email: olev, language: 'en' })).rejects.toThrow(/language/i);
});

/**
 * No page is operator-only until the triage list exists, so these two
 * tests add pages of their own with the guards, the way a later area will.
 */
function appWithGuardedPages(): TestApp {
  const app = startApp();
  const deps = { db: testDatabase(), clock: app.clock };
  app.app.get('/probe/staff', requireStaff(deps), (c) => {
    const { id, role, displayName, language } = (c as unknown as { var: StaffEnv['Variables'] }).var.account;
    return c.text(`${typeof id} ${role} ${displayName} ${language} ${c.var.lang}`);
  });
  app.app.get('/probe/operator', requireOperator(deps), (c) => c.text('operators only'));
  return app;
}

test('the guard tells a page who is signed in', async () => {
  const app = appWithGuardedPages();
  const handler = await signedInHandler(app, { displayName: 'Hele Handler', language: 'en' });

  const page = await handler.get('/probe/staff');

  expect(await page.text()).toBe('number handler Hele Handler en en');
});

test('an operator-only page refuses a handler and anyone without a session', async () => {
  const app = appWithGuardedPages();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app);
  const visitor = app.browser();

  expect(await (await operator.get('/probe/operator')).text()).toBe('operators only');

  const refused = await handler.get('/probe/operator');
  expect(refused.status).toBe(403);
  expect(await refused.text()).not.toContain('operators only');

  await visitor.get('/probe/operator');
  expect(visitor.location).toBe('/sign-in');
});

// Returning to the page that was asked for

test('someone who opens a link from an email while signed out lands on that page after signing in', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  await sendConfirmedRequest(app, { description: 'Printer ei prindi.' });
  const requestLink = app.outbox.to(olev).at(-1)!.links[0]!;
  const operator = app.browser();

  await operator.get(requestLink);
  expect(operator.location).toBe('/sign-in');
  await operator.post('/sign-in', { email: olev });
  const link = app.outbox.to(olev).at(-1)!.links[0]!;
  await operator.get(link);
  const landed = await operator.post(link);

  expect(operator.location).toBe(new URL(requestLink).pathname);
  expect(await landed.text()).toContain('Printer ei prindi.');
});

test('the page asked for is returned to with its query, and only once', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const operator = app.browser();

  await operator.get('/staff/accounts?from=email');
  await signIn(app, operator, olev);
  expect(operator.location).toBe('/staff/accounts?from=email');

  await operator.post('/sign-out');
  await signIn(app, operator, olev);
  expect(operator.location).toBe('/staff');
});

test('the sign-in link opened in another browser, or half an hour later, lands on the staff page', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const first = app.browser();
  await first.get('/staff/accounts');
  await first.post('/sign-in', { email: olev });

  const other = app.browser();
  await other.post(app.outbox.to(olev).at(-1)!.links[0]!);
  expect(other.location).toBe('/staff');

  app.clock.advance({ minutes: 31 });
  await signIn(app, first, olev);
  expect(first.location).toBe('/staff');
});

test('a form that was posted while signed out is not returned to', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const operator = app.browser();

  await operator.post('/staff/profile', { displayName: 'Keegi Teine', language: 'en' });
  expect(operator.location).toBe('/sign-in');
  await signIn(app, operator, olev);

  expect(operator.location).toBe('/staff');
});

test('nobody can choose where someone else lands by asking for a link in their name', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const attacker = app.browser();
  await attacker.get('/staff/accounts');
  await attacker.post('/sign-in?next=https://evil.example.com/&return_to=/staff/accounts', {
    email: olev,
    next: 'https://evil.example.com/',
    return_to: 'https://evil.example.com/',
  });
  const link = app.outbox.to(olev).at(-1)!.links[0]!;

  expect(link).not.toMatch(/evil|accounts|next|return/);
  const operator = app.browser();
  await operator.get(link);
  await operator.post(link);

  expect(operator.location).toBe('/staff');
});

test('a remembered destination that is not a path of this app is never followed', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });
  const hostile = [
    'https://evil.example.com/',
    'http://evil.example.com/staff',
    '//evil.example.com/staff',
    '/\\evil.example.com',
    '\\\\evil.example.com',
    '/\t/evil.example.com',
    '/\n/evil.example.com',
    ' //evil.example.com',
    '/staff\r\nSet-Cookie: session=x',
    'javascript:alert(1)',
    'evil.example.com',
    'staff',
    '/%2F/evil.example.com/../..//evil.example.com',
    '/sign-in/link/abc',
    '/sign-out',
    '',
    `/${'a'.repeat(3000)}`,
  ];

  for (const value of hostile) {
    const link = await askForLink(app, olev);
    const response = await app.app.request(link, {
      method: 'POST',
      headers: { ...fromOwnPage(app), Cookie: `return_to=${encodeURIComponent(value)}` },
    });
    const location = response.headers.get('Location') ?? '';

    expect(response.status, value).toBe(303);
    expect(location.startsWith('/') && !location.startsWith('//') && !location.includes('\\'), `${value} -> ${location}`).toBe(true);
    expect(new URL(location, app.settings.baseUrl).origin, value).toBe('https://murekast.example.com');
    if (!value.startsWith('/%2F')) expect(location, value).toBe('/staff');
    // Each link is used up, so the cap of five links at once is never reached.
  }
});

test('the destination cookie is HttpOnly and SameSite=Lax, and is cleared at sign-in', async () => {
  const app = startApp();
  await createOperator(app, { email: olev });

  const sent = await app.app.request(`${app.settings.baseUrl}/staff/accounts`);
  const set = sent.headers.getSetCookie().find((line) => line.startsWith('return_to='))!;
  expect(set).toContain('HttpOnly');
  expect(set).toContain('SameSite=Lax');
  expect(set).toContain('Secure');
  expect(set).toContain('Max-Age=1800');

  const link = await askForLink(app, olev);
  const signedIn = await app.app.request(link, { method: 'POST', headers: { ...fromOwnPage(app), Cookie: set.split(';')[0]! } });
  expect(signedIn.headers.get('Location')).toBe('/staff/accounts');
  expect(signedIn.headers.getSetCookie().find((line) => line.startsWith('return_to='))).toMatch(/Max-Age=0/);
});
