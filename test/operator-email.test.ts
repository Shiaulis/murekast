import { expect, test } from 'vitest';
import { startApp } from './support/app.js';
import { sendRequest } from './support/requests.js';
import { createHandler, createOperator, deactivate, signIn } from './support/staff.js';

test('a confirmed request emails every active operator, each in their own language', async () => {
  const app = startApp();
  await createOperator(app, { email: 'olev@example.com', displayName: 'Olev Operaator', language: 'et' });
  await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operator', language: 'en' });
  await createHandler(app, { email: 'hele@example.com' });
  const link = await sendRequest(app, { priority: 'urgent', topic: 'website' });

  await app.browser().get(link);

  const [toOlev, ...moreToOlev] = app.outbox.to('olev@example.com');
  const [toOskar, ...moreToOskar] = app.outbox.to('oskar@example.com');
  expect(moreToOlev).toHaveLength(0);
  expect(moreToOskar).toHaveLength(0);

  expect(toOlev!.language).toBe('et');
  expect(toOlev!.subject).toBe('Uus pöördumine [Kiire]: Veebileht');
  expect(toOlev!.text).toContain('Mari Maasikas');
  expect(toOlev!.text).toContain('Kodulehe üritustekalender ei avane.');

  expect(toOskar!.language).toBe('en');
  expect(toOskar!.subject).toBe('New request [Urgent]: Website');

  expect(app.outbox.to('hele@example.com')).toHaveLength(0);
});

test('the link in the operator email opens the request for a signed-in operator', async () => {
  const app = startApp();
  const olev = await createOperator(app, { email: 'olev@example.com' });
  const operator = app.browser();
  await signIn(app, operator, olev.email);
  await app.browser().get(await sendRequest(app));

  const link = app.outbox.to('olev@example.com').at(-1)!.links[0]!;
  expect(link).toMatch(/^https:\/\/murekast\.example\.com\/requests\/\d+$/);
  const page = await operator.get(link);

  expect(page.status).toBe(200);
  const html = await page.text();
  expect(html).toContain('Mari Maasikas');
  expect(html).toContain('mari@example.com');
});

test('opening the confirmation link again sends no second operator email', async () => {
  const app = startApp();
  await createOperator(app, { email: 'olev@example.com' });
  const link = await sendRequest(app);
  const requester = app.browser();

  await requester.get(link);
  app.clock.advance({ days: 1 });
  await requester.get(link);
  await app.browser().get(link);

  expect(app.outbox.to('olev@example.com')).toHaveLength(1);
});

test('an unconfirmed request sends no operator email', async () => {
  const app = startApp();
  await createOperator(app, { email: 'olev@example.com' });

  await sendRequest(app);
  app.clock.advance({ days: 3 });

  expect(app.outbox.to('olev@example.com')).toHaveLength(0);
});

test('a deactivated operator gets no email', async () => {
  const app = startApp();
  await createOperator(app, { email: 'olev@example.com' });
  await createOperator(app, { email: 'ott@example.com' });
  await deactivate('ott@example.com');

  await app.browser().get(await sendRequest(app));

  expect(app.outbox.to('olev@example.com')).toHaveLength(1);
  expect(app.outbox.to('ott@example.com')).toHaveLength(0);
});

test('every email the app sends has the operator address as Reply-To', async () => {
  const app = startApp({ settings: { operatorEmail: 'abi@example.com' } });
  await createOperator(app, { email: 'olev@example.com' });

  const link = await sendRequest(app);
  await app.browser().get(link);
  await app.browser().post('/sign-in', { email: 'olev@example.com' });

  const confirmation = app.outbox.to('mari@example.com');
  const toOperator = app.outbox.to('olev@example.com');
  expect(confirmation.map((email) => email.subject)).toEqual(['Kinnita oma pöördumine [Oluline]']);
  expect(toOperator.map((email) => email.subject)).toEqual([
    'Uus pöördumine [Oluline]: Veebileht',
    'Sisselogimislink: Näidisühing',
  ]);
  expect(app.outbox.emails).toHaveLength(3);
  for (const email of app.outbox.emails) expect(email.replyTo).toBe('abi@example.com');
});
