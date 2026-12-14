import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { assignRequest, handlerChoice, newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { board, boardCards } from './support/board.js';
import { png } from './support/images.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { createHandler, createOperator, deactivate, signedInHandler, signedInOperator, signIn } from './support/staff.js';

const olev = 'operator.olev@example.com';
const hele = 'handler.hele@example.com';

/** The address of the newest Unconfirmed request, from the triage list's Unconfirmed section. */
async function newestUnconfirmedPath(operator: Browser): Promise<string> {
  const html = await (await operator.get('/triage')).text();
  const section = html.match(/<section class="triage-section" id="unconfirmed"[\s\S]*?<\/section>/)?.[0] ?? '';
  const link = section.match(/<tr class="triage-row">[\s\S]*?href="([^"]*)"/)?.[1];
  if (!link) throw new Error('No request in the Unconfirmed section');
  return link;
}

/** The names in the New section of the triage list. */
async function newInTriage(operator: Browser): Promise<string> {
  const html = await (await operator.get('/triage')).text();
  return html.match(/<section class="triage-section" id="new"[\s\S]*?<\/section>/)?.[0] ?? '';
}

/** The status shown in the request view. */
async function statusOf(operator: Browser, path: string): Promise<string | undefined> {
  const html = await (await operator.get(path)).text();
  return html.match(/<p class="request-status">[^<]*<strong>([^<]*)<\/strong>/)?.[1];
}

async function operatorAndHandler(app: TestApp) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  return { operator, handler };
}

// Who may not

test('an Unconfirmed request cannot be assigned, even by posting the form directly', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  const path = await newestUnconfirmedPath(operator);
  // The choice an operator would post, learnt from a New request's form.
  await sendConfirmedRequest(app, { name: 'Kinnitatud Kati' });
  const choice = await handlerChoice(operator, newestRequestPath(app), 'Hele Handler');
  const emails = app.outbox.emails.length;

  const view = await (await operator.get(path)).text();
  expect(view).toContain('Ootav Olga');
  expect(view).not.toContain(`action="${path}/assign"`);
  expect(view).toContain('Kinnitamata pöördumist ei saa määrata.');

  const posted = await operator.post(`${path}/assign`, { handler: choice! });

  expect(posted.status).toBe(409);
  expect(await posted.text()).toContain('Kinnitamata pöördumist ei saa määrata');
  expect(await statusOf(operator, path)).toBe('Kinnitamata');
  expect(app.outbox.emails).toHaveLength(emails);
  expect((await board(handler)).flatMap((group) => group.cards)).toEqual([]);
  expect((await handler.get(path)).status).toBe(404);
});

test('once confirmed by hand, the same request can be assigned', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  const path = await newestUnconfirmedPath(operator);

  await operator.post(`${path}/confirm`);
  const assigned = await assignRequest(operator, path, 'Hele Handler');

  expect(assigned.status).toBe(200);
  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await boardCards(handler, 'todo')).toHaveLength(1);
});

test('a handler cannot assign a request or change its topic and priority', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  await sendConfirmedRequest(app, { topic: 'website', priority: 'major' });
  const newPath = newestRequestPath(app);
  const choice = await handlerChoice(operator, newPath, 'Hele Handler');
  const ownPath = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Minu Mari', topic: 'website', priority: 'major' });
  const emails = app.outbox.emails.length;

  const assign = await handler.post(`${newPath}/assign`, { handler: choice! });
  const correctNew = await handler.post(`${newPath}/topic-and-priority`, { topic: 'software', priority: 'urgent' });
  const correctOwn = await handler.post(`${ownPath}/topic-and-priority`, { topic: 'software', priority: 'urgent' });

  expect([assign.status, correctNew.status, correctOwn.status]).toEqual([403, 403, 403]);
  expect(await statusOf(operator, newPath)).toBe('Uus');
  expect(await boardCards(handler, 'todo')).toEqual(['Minu Mari Oluline Veebileht Oodanud 0 päeva']);
  const own = await (await handler.get(ownPath)).text();
  expect(own).not.toContain('/topic-and-priority');
  expect(own).not.toContain('/assign"');
  expect(app.outbox.emails).toHaveLength(emails);
});

test('someone not signed in cannot assign or change anything', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  const choice = await handlerChoice(operator, path, 'Hele Handler');
  const visitor = app.browser();

  await visitor.post(`${path}/assign`, { handler: choice! });
  expect(visitor.location).toBe('/sign-in');
  await visitor.post(`${path}/topic-and-priority`, { topic: 'software', priority: 'urgent' });
  expect(visitor.location).toBe('/sign-in');
  await visitor.get('/board');
  expect(visitor.location).toBe('/sign-in');

  expect(await statusOf(operator, path)).toBe('Uus');
});

test('a deactivated account is not offered and is refused if posted', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  const choice = await handlerChoice(operator, path, 'Hele Handler');
  expect(choice).toBeDefined();
  await deactivate(hele);
  const emails = app.outbox.emails.length;

  expect(await handlerChoice(operator, path, 'Hele Handler')).toBeUndefined();
  const posted = await operator.post(`${path}/assign`, { handler: choice! });

  expect(posted.status).toBe(422);
  expect(await posted.text()).toContain('Vali käsitlejaks aktiivne konto.');
  expect(await statusOf(operator, path)).toBe('Uus');
  expect(app.outbox.emails).toHaveLength(emails);
});

test('an account that does not exist, or no choice at all, is refused', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);

  for (const handler of ['', '999999', 'abc', '-1', '1.5', '1 or 1=1', '99999999999999999999']) {
    const posted = await operator.post(`${path}/assign`, { handler });
    expect(posted.status, handler).toBe(422);
  }
  expect((await operator.post(`${path}/assign`)).status).toBe(422);
  expect(await statusOf(operator, path)).toBe('Uus');
});

test('an already assigned request cannot be assigned again, to anyone', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  const tiit = await handlerChoice(operator, path, 'Teine Tiit');
  await assignRequest(operator, path, 'Hele Handler');
  const emails = app.outbox.emails.length;

  const view = await (await operator.get(path)).text();
  expect(view).not.toContain(`action="${path}/assign"`);
  const again = await operator.post(`${path}/assign`, { handler: tiit! });

  expect(again.status).toBe(409);
  expect(await again.text()).toContain('See pöördumine on juba määratud.');
  expect(await boardCards(handler, 'todo')).toHaveLength(1);
  expect(await boardCards(other, 'todo')).toHaveLength(0);
  expect((await other.get(path)).status).toBe(404);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('assigning a request that does not exist shows a not-found page', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  for (const path of ['/requests/999999', '/requests/abc', '/requests/0']) {
    expect((await operator.post(`${path}/assign`, { handler: '1' })).status, path).toBe(404);
    expect((await operator.post(`${path}/topic-and-priority`, { topic: 'website', priority: 'minor' })).status, path).toBe(404);
  }
});

// Who may open what

test('a handler opens a request assigned to them, and nobody else’s', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  const helesPath = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Mari Maasikas', description: 'Printer ei prindi.' });
  const tiitsPath = await sendAssignedRequest(app, operator, 'Teine Tiit', { name: 'Kati Kask', description: 'Parool ei tööta.' });

  const own = await handler.get(helesPath);
  expect(own.status).toBe(200);
  const html = await own.text();
  expect(html).toContain('Printer ei prindi.');
  expect(html).toContain('Teha');
  expect(html).toContain('Käsitleja: Hele Handler');

  const someoneElses = await handler.get(tiitsPath);
  expect(someoneElses.status).toBe(404);
  expect(await someoneElses.text()).not.toContain('Kati Kask');
  expect((await other.get(helesPath)).status).toBe(404);
  expect((await other.get(tiitsPath)).status).toBe(200);
  expect((await operator.get(helesPath)).status).toBe(200);
  expect((await operator.get(tiitsPath)).status).toBe(200);
});

test('a handler never opens an Unconfirmed or a New request, by address either', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  const unconfirmed = await newestUnconfirmedPath(operator);
  await sendConfirmedRequest(app, { name: 'Uus Uku' });
  const fresh = newestRequestPath(app);

  for (const path of [unconfirmed, fresh]) {
    const page = await handler.get(path);
    expect(page.status, path).toBe(404);
    expect(await page.text()).not.toMatch(/Ootav Olga|Uus Uku/);
  }
  expect((await board(handler)).flatMap((group) => group.cards)).toEqual([]);
  expect((await handler.get('/triage')).status).toBe(403);
});

test('an operator who is made a handler keeps only the requests assigned to them', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const second = await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operaator' });
  const oskar = app.browser();
  await signIn(app, oskar, second.email);
  await createHandler(app, { email: hele, displayName: 'Hele Handler' });
  const oskarsPath = await sendAssignedRequest(app, operator, 'Oskar Operaator', { name: 'Mari Maasikas' });
  const helesPath = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Kati Kask' });
  expect((await oskar.get(helesPath)).status).toBe(200);

  await operator.post(`/staff/accounts/${second.id}`, { email: second.email, role: 'handler' });

  expect((await oskar.get(oskarsPath)).status).toBe(200);
  expect((await oskar.get(helesPath)).status).toBe(404);
  expect(await boardCards(oskar, 'todo')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva']);
});

// Assigning

test('an operator assigns a New request to a handler: it becomes To do and leaves the triage list', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  await sendConfirmedRequest(app, { name: 'Mari Maasikas' });
  const path = newestRequestPath(app);
  expect(await newInTriage(operator)).toContain('Mari Maasikas');
  app.clock.advance({ hours: 3, minutes: 5 });

  const assigned = await assignRequest(operator, path, 'Hele Handler');

  expect(assigned.status).toBe(200);
  expect(operator.location).toBe(path);
  const html = await assigned.text();
  expect(html).toContain('Olek: <strong>Teha</strong>');
  expect(html).toContain('Käsitleja: Hele Handler');
  expect(html).toContain('Määratud 14. detsember 2026 kell 13:05');
  expect(await newInTriage(operator)).not.toContain('Mari Maasikas');
  expect(await boardCards(handler, 'todo')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva']);
});

test('an operator can assign a request to themselves, or to another operator', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { displayName: 'Olev Operaator' });
  const second = await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operaator' });
  const oskar = app.browser();
  await signIn(app, oskar, second.email);

  await sendConfirmedRequest(app, { name: 'Mari Maasikas' });
  const mine = newestRequestPath(app);
  expect(await (await operator.get(mine)).text()).toContain('Olev Operaator (mina)');
  await assignRequest(operator, mine, 'Olev Operaator');
  await sendAssignedRequest(app, operator, 'Oskar Operaator', { name: 'Kati Kask' });

  expect(await statusOf(operator, mine)).toBe('Teha');
  expect(await (await operator.get(mine)).text()).toContain('Käsitleja: Olev Operaator');
  expect(await boardCards(operator, 'todo')).toEqual([
    'Mari Maasikas Oluline Veebileht Oodanud 0 päeva Käsitleja: Olev Operaator',
    'Kati Kask Oluline Veebileht Oodanud 0 päeva Käsitleja: Oskar Operaator',
  ]);
});

test('pressing Assign twice assigns once and sends one email', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  const choice = await handlerChoice(operator, path, 'Hele Handler');

  const [first, second] = await Promise.all([
    operator.post(`${path}/assign`, { handler: choice! }),
    operator.post(`${path}/assign`, { handler: choice! }),
  ]);

  expect([first.status, second.status].sort()).toEqual([200, 409]);
  expect(app.outbox.to(hele).filter((email) => email.subject.startsWith('Sulle määrati'))).toHaveLength(1);
});

// The handler email

test('the handler gets an email in their language, with the priority in the subject and a link to the request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: 'en' });
  await sendConfirmedRequest(app, {
    name: 'Mari Maasikas',
    topic: 'email-accounts',
    priority: 'urgent',
    description: 'Ei saa e-posti kätte.',
  });
  const path = newestRequestPath(app);
  const emails = app.outbox.emails.length;

  await assignRequest(operator, path, 'Hele Handler');

  expect(app.outbox.emails).toHaveLength(emails + 1);
  const email = app.outbox.last();
  expect(email.to).toBe(hele);
  expect(email.language).toBe('en');
  expect(email.subject).toBe('A request was assigned to you [Urgent]: Email & accounts');
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.text).toContain('Mari Maasikas');
  expect(email.text).toContain('Ei saa e-posti kätte.');
  expect(email.links).toEqual([`https://murekast.example.com${path}`]);

  const opened = await handler.get(email.links[0]!);
  expect(opened.status).toBe(200);
  expect(await opened.text()).toContain('Ei saa e-posti kätte.');
});

test('the email carries the topic and priority as the operator corrected them, in Estonian for an Estonian account', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  await sendConfirmedRequest(app, { topic: 'other', priority: 'minor' });
  const path = newestRequestPath(app);

  await operator.post(`${path}/topic-and-priority`, { topic: 'software', priority: 'major' });
  await assignRequest(operator, path, 'Hele Handler');

  expect(app.outbox.last().to).toBe(hele);
  expect(app.outbox.last().subject).toBe('Sulle määrati pöördumine [Oluline]: Tarkvara');
});

test('an operator who assigns a request to themselves gets the email too', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { displayName: 'Olev Operaator' });
  await sendConfirmedRequest(app, { priority: 'minor' });

  await assignRequest(operator, newestRequestPath(app), 'Olev Operaator');

  expect(app.outbox.last().to).toBe(olev);
  expect(app.outbox.last().subject).toBe('Sulle määrati pöördumine [Tavaline]: Veebileht');
});

// Topic and priority

test('an operator corrects the topic and priority of a New request, and nothing else changes', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  await sendConfirmedRequest(app, { topic: 'website', priority: 'minor' });
  const path = newestRequestPath(app);
  const emails = app.outbox.emails.length;

  const form = await (await operator.get(path)).text();
  expect(form).toMatch(/<option value="website" selected[^>]*>Veebileht/);
  expect(form).toMatch(/<option value="minor" selected[^>]*>Tavaline/);
  const saved = await operator.post(`${path}/topic-and-priority`, { topic: 'email-accounts', priority: 'urgent' });

  expect(saved.status).toBe(200);
  expect(operator.location).toBe(path);
  const html = await saved.text();
  expect(html).toMatch(/<option value="email-accounts" selected[^>]*>E-post ja kontod/);
  expect(html).toMatch(/<option value="urgent" selected[^>]*>Kiire/);
  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await newInTriage(operator)).toMatch(/E-post ja kontod[\s\S]*Kiire/);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('an operator corrects topic and priority on an Unconfirmed and on an assigned request too', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com', topic: 'other', priority: 'minor' });
  const unconfirmed = await newestUnconfirmedPath(operator);
  const assigned = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Mari Maasikas', topic: 'other', priority: 'minor' });
  const emails = app.outbox.emails.length;

  for (const path of [unconfirmed, assigned]) {
    const saved = await operator.post(`${path}/topic-and-priority`, { topic: 'software', priority: 'urgent' });
    expect(saved.status, path).toBe(200);
  }

  expect(await statusOf(operator, unconfirmed)).toBe('Kinnitamata');
  expect(await statusOf(operator, assigned)).toBe('Teha');
  expect(await boardCards(handler, 'todo')).toEqual(['Mari Maasikas Kiire Tarkvara Oodanud 0 päeva']);
  expect(await (await handler.get(assigned)).text()).toContain('Käsitleja: Hele Handler');
  expect(app.outbox.emails).toHaveLength(emails);
});

test('a topic or priority that is not on the list is refused and nothing is saved', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { topic: 'website', priority: 'minor' });
  const path = newestRequestPath(app);

  const badTopic = await operator.post(`${path}/topic-and-priority`, { topic: 'nonsense', priority: 'urgent' });
  const badPriority = await operator.post(`${path}/topic-and-priority`, { topic: 'software', priority: 'critical' });
  const nothing = await operator.post(`${path}/topic-and-priority`);

  expect([badTopic.status, badPriority.status, nothing.status]).toEqual([422, 422, 422]);
  expect(await badTopic.text()).toContain('Vali teema nimekirjast.');
  expect(await badPriority.text()).toContain('Vali prioriteet nimekirjast.');
  const html = await (await operator.get(path)).text();
  expect(html).toMatch(/<option value="website" selected/);
  expect(html).toMatch(/<option value="minor" selected/);
});

test('a deleted request is gone from the board, and deleting an assigned request works', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');

  const deleted = await operator.post(`${path}/delete`);

  expect(deleted.status).toBe(200);
  expect((await handler.get(path)).status).toBe(404);
  expect(await boardCards(handler, 'todo')).toEqual([]);
});

test('the requester sees on their request page that the request is To do, in their language', async () => {
  const app = startApp();
  const { operator } = await operatorAndHandler(app);
  const requestPage = await sendRequest(app, { email: 'mari@example.com' }, '/request?lang=en');
  await app.browser().get(requestPage);
  await assignRequest(operator, newestRequestPath(app), 'Hele Handler');

  const page = await app.browser().get(requestPage);
  const html = await page.text();

  expect(page.status).toBe(200);
  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Status: <strong>To do</strong>');
  expect(app.outbox.to('mari@example.com')).toHaveLength(1);
});

test('a request does not stay with a handler who is deactivated: it leaves the board and can be assigned again', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');

  await deactivate(hele);

  expect(await boardCards(operator, 'todo')).toEqual([]);
  const view = await operator.get(path);
  const html = await view.text();
  expect(view.status).toBe(200);
  expect(html).not.toContain('Käsitleja: Hele Handler');
  expect(html).toContain(`action="${path}/assign"`);
  await handler.get(path);
  expect(handler.location).toBe('/sign-in');
});

test('a handler fetches the image of a request assigned to them, and of nobody else’s', async () => {
  const app = startApp();
  const { operator, handler } = await operatorAndHandler(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await sendConfirmedRequest(app, { image: png() });
  const path = newestRequestPath(app);
  expect((await handler.get(`${path}/image`)).status).toBe(404);

  await assignRequest(operator, path, 'Hele Handler');

  const image = await handler.get(`${path}/image`);
  expect(image.status).toBe(200);
  expect(image.headers.get('Content-Type')).toBe('image/png');
  expect(await (await handler.get(path)).text()).toContain(`<img src="${path}/image"`);
  const forOther = await other.get(`${path}/image`);
  expect(forOther.status).toBe(404);
  expect(forOther.headers.get('Content-Type')).not.toBe('image/png');
});
