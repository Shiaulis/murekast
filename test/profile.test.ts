import { expect, test } from 'vitest';
import { fromOwnPage, startApp, type TestApp } from './support/app.js';
import { signedInHandler, signedInOperator, signIn } from './support/staff.js';

const hele = 'handler.hele@example.com';

async function staffPageWith(app: TestApp, cookie: string): Promise<number> {
  return (await app.app.request(`${app.settings.baseUrl}/staff`, { headers: { Cookie: cookie } })).status;
}

async function rawSignIn(app: TestApp, email: string): Promise<string> {
  await app.browser().post('/sign-in', { email });
  const link = app.outbox.to(email).at(-1)!.links[0]!;
  const response = await app.app.request(link, { method: 'POST', headers: fromOwnPage(app) });
  return response.headers.getSetCookie().find((line) => line.startsWith('session='))!.split(';')[0]!;
}

test('each person sets their own display name', async () => {
  const app = startApp();
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });

  await handler.post('/staff/profile', { displayName: '  Hele Haldur ', language: 'et' });

  expect(handler.location).toBe('/staff/profile?saved');
  expect(await (await handler.get('/staff/profile?saved')).text()).toContain('Salvestatud.');
  expect(await (await handler.get('/staff/profile')).text()).toContain('value="Hele Haldur"');
  await app.browser().post('/sign-in', { email: hele });
  expect(app.outbox.to(hele).at(-1)!.text).toContain('Tere, Hele Haldur!');
});

test('a display name cannot be empty', async () => {
  const app = startApp();
  const handler = await signedInHandler(app, { displayName: 'Hele Handler', language: 'en' });

  const page = await handler.post('/staff/profile', { displayName: '   ', language: 'en' });

  expect(page.status).toBe(422);
  expect(await page.text()).toContain('Enter a name.');
  expect(await (await handler.get('/staff/profile')).text()).toContain('value="Hele Handler"');
});

test('the language chosen on the profile is the language of the next page and of that person’s emails', async () => {
  const app = startApp();
  const handler = await signedInHandler(app, { email: hele, language: 'et' });

  const saved = await handler.post('/staff/profile', { displayName: 'Hele Handler', language: 'en' });

  expect(await saved.text()).toContain('<html lang="en">');
  const next = await (await handler.get('/staff/profile')).text();
  expect(next).toContain('<html lang="en">');
  expect(next).toContain('My profile');

  await app.browser().post('/sign-in', { email: hele });
  expect(app.outbox.to(hele).at(-1)!.language).toBe('en');
});

test('only a language the deployment offers can be chosen', async () => {
  const app = startApp({ settings: { languages: ['et'], defaultLanguage: 'et' } });
  const handler = await signedInHandler(app);

  const page = await handler.post('/staff/profile', { displayName: 'Hele Handler', language: 'en' });

  expect(page.status).toBe(422);
  expect(await (await handler.get('/staff/profile')).text()).toContain('<html lang="et">');
});

test('staff pages have no language links: the language is set on the profile', async () => {
  const app = startApp();
  const handler = await signedInHandler(app);

  expect(await (await handler.get('/staff/profile')).text()).not.toContain('?lang=');
  expect(await (await handler.get('/staff')).text()).not.toContain('?lang=');

  // Public pages keep theirs.
  expect(await (await handler.get('/')).text()).toContain('?lang=en');
});

test('a handler cannot change their own sign-in email', async () => {
  const app = startApp();
  const handler = await signedInHandler(app, { email: hele, language: 'en' });

  const profile = await (await handler.get('/staff/profile')).text();
  expect(profile).toContain(hele);
  expect(profile).toContain('Only an operator can change your sign-in email.');
  expect(profile).not.toContain('name="email"');

  await handler.post('/staff/profile', { displayName: 'Hele Handler', language: 'en', email: 'hele.uus@example.com' });

  expect(await (await handler.get('/staff/profile')).text()).toContain(hele);
  await app.browser().post('/sign-in', { email: 'hele.uus@example.com' });
  expect(app.outbox.to('hele.uus@example.com')).toHaveLength(0);
});

test('signing out on all other devices ends every other session, and this device stays signed in', async () => {
  const app = startApp();
  const laptop = await signedInHandler(app, { email: hele });
  expect(await (await laptop.get('/staff/profile')).text()).toContain('Logi välja kõigis teistes seadmetes</button>');
  const phone = app.browser();
  await signIn(app, phone, hele);
  const tabletCookie = await rawSignIn(app, hele);
  const operator = await signedInOperator(app);

  await laptop.post('/staff/profile/sign-out-everywhere');

  expect(laptop.location).toBe('/staff/profile?signed-out');
  expect(await (await laptop.get('/staff/profile?signed-out')).text()).toContain('välja logitud kõigis teistes seadmetes');
  expect(await (await laptop.get('/staff/profile')).text()).toContain('value="Hele Handler"');
  await phone.get('/staff');
  expect(phone.location).toBe('/sign-in');
  expect(await staffPageWith(app, tabletCookie)).toBe(303);
  await operator.get('/staff/profile');
  expect(operator.location).toBe('/staff/profile');
});

test('the profile is for staff only', async () => {
  const app = startApp();
  const visitor = app.browser();

  await visitor.get('/staff/profile');
  expect(visitor.location).toBe('/sign-in');
  const posted = await app.app.request(`${app.settings.baseUrl}/staff/profile/sign-out-everywhere`, {
    method: 'POST',
    headers: fromOwnPage(app),
  });
  expect(posted.status).toBe(303);
  expect(posted.headers.get('Location')).toBe('/sign-in');
});
