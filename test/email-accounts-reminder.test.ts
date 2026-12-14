import { expect, test } from 'vitest';
import { startApp } from './support/app.js';
import { newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { sendConfirmedRequest } from './support/requests.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

const reminder = 'kontrolli pöördujaga üle teise usaldusväärse kanali kaudu, näiteks helistades';

test('a request with the topic Email & accounts shows staff the reminder to check through a second trusted channel', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', { topic: 'email-accounts' });

  expect(await (await handler.get(path)).text()).toContain(reminder);
  expect(await (await operator.get(path)).text()).toContain(reminder);
  // Not to the requester.
  expect(await (await app.browser().get(app.outbox.to('mari@example.com')[0]!.links[0]!)).text()).not.toContain(reminder);
});

test('other topics show no reminder', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  for (const topic of ['software', 'website', 'idea-feedback', 'other']) {
    await sendConfirmedRequest(app, { topic });
    expect(await (await operator.get(newestRequestPath(app))).text()).not.toContain(reminder);
  }
});

test('the reminder follows the topic’s key, not its name', async () => {
  const topics = [
    { key: 'email-accounts', name: { et: 'Meil', en: 'Mail' } },
    { key: 'mail-and-logins', name: { et: 'E-post ja kontod', en: 'Email & accounts' } },
  ];
  const app = startApp({ settings: { topics } });
  const operator = await signedInOperator(app);

  await sendConfirmedRequest(app, { topic: 'email-accounts' });
  expect(await (await operator.get(newestRequestPath(app))).text()).toContain(reminder);
  await sendConfirmedRequest(app, { topic: 'mail-and-logins' });
  expect(await (await operator.get(newestRequestPath(app))).text()).not.toContain(reminder);
});

test('the reminder is in the reader’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { language: 'en' });
  await sendConfirmedRequest(app, { topic: 'email-accounts' });

  expect(await (await operator.get(newestRequestPath(app))).text()).toContain(
    'Before any password reset, account change or access grant, check with the requester through a second trusted channel, such as a phone call.',
  );
});
