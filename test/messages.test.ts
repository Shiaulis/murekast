import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { assignRequest, newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { messagesIn, messagesOnRequestPage, requestPageLink, writeMessage, writeOnRequestPage } from './support/messages.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { createOperator, signedInHandler, signedInOperator, signIn } from './support/staff.js';

/**
 * Messages from the staff side: who may write one, how it is signed, and
 * the email the requester gets. The requester's side is in
 * `requester-messages.test.ts`.
 */

const hele = 'handler.hele@example.com';
const mari = 'mari@example.com';

async function setUp(app: TestApp, fields: Parameters<typeof sendAssignedRequest>[3] = {}) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', fields);
  return { operator, handler, path };
}

/** The status shown in the request view. */
async function statusOf(browser: Browser, path: string): Promise<string | undefined> {
  const html = await (await browser.get(path)).text();
  return html.match(/<p class="request-status">[^<]*<strong>([^<]*)<\/strong>/)?.[1];
}

// Who may not

test('a handler cannot write a message on someone else’s request, even by posting the form directly', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  const emails = app.outbox.emails.length;

  const posted = await other.post(`${path}/messages`, { message: 'Võõras sõnum.' });

  expect(posted.status).toBe(404);
  expect(await posted.text()).toContain('Pöördumist ei leitud');
  expect(await messagesIn(operator, path)).toEqual([]);
  expect(await messagesOnRequestPage(app.browser(), requestPageLink(app))).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('a handler cannot write a message on a New request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  const emails = app.outbox.emails.length;

  expect((await handler.post(`${path}/messages`, { message: 'Proov.' })).status).toBe(404);

  expect(await messagesIn(operator, path)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('nobody writes a message on an Unconfirmed request, so no email goes to an address nobody proved is theirs', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { name: 'Uus Uku', email: 'uku@example.com' });
  const firstId = Number(newestRequestPath(app).split('/').at(-1));
  const link = await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  const path = `/requests/${firstId + 1}`;
  const emails = app.outbox.emails.length;

  const view = await (await operator.get(path)).text();
  expect(view).toContain('Ootav Olga');
  expect(view).toContain('Kinnitamata');
  expect(view).not.toContain(`action="${path}/messages"`);

  const posted = await operator.post(`${path}/messages`, { message: 'Kas see oled sina?' });

  expect(posted.status).toBe(409);
  expect(await posted.text()).toContain('Pöördumine on kinnitamata');
  expect(app.outbox.emails).toHaveLength(emails);
  expect(app.outbox.to('olga@example.com')).toHaveLength(1);
  expect(await statusOf(operator, path)).toBe('Kinnitamata');

  // Once confirmed, nothing written before shows up.
  expect(await messagesOnRequestPage(app.browser(), link)).toEqual([]);
});

test('someone not signed in cannot write a message', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const emails = app.outbox.emails.length;

  const posted = await app.browser().post(`${path}/messages`, { message: 'Anonüümne.' });

  expect(await posted.text()).toContain('action="/sign-in"');
  expect(await messagesIn(operator, path)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('an empty or too long message is refused with a clear error, and what was typed is kept', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const emails = app.outbox.emails.length;

  const empty = await handler.post(`${path}/messages`, { message: '  \n ' });
  expect(empty.status).toBe(422);
  expect(await empty.text()).toContain('Sõnum on tühi');

  const long = 'Väga pikk sõnum. '.repeat(300);
  const tooLong = await handler.post(`${path}/messages`, { message: long });
  const html = await tooLong.text();
  expect(tooLong.status).toBe(422);
  expect(html).toContain('Sõnum on liiga pikk: kuni 5000 märki.');
  expect(html).toContain(long);
  expect(html).toContain(`action="${path}/messages"`);

  expect(await messagesIn(operator, path)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('a message of exactly 5000 characters is accepted', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);

  const posted = await handler.post(`${path}/messages`, { message: 'a'.repeat(5000) });

  expect(posted.status).toBe(200);
  expect(await messagesIn(handler, path)).toHaveLength(1);
});

// Who may, and what the requester gets

test('the handler writes a message: it is in the request view, and the requester gets an email with the text and the button', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app, { priority: 'urgent' });
  const before = app.outbox.emails.length;
  app.clock.advance({ minutes: 30 });

  const written = await writeMessage(handler, path, '  Mis brauserit sa kasutad?\nJa mis seadmes?  ');

  expect(written.status).toBe(200);
  // The browser lands on the messages, far down the page, not on its top.
  expect(handler.location).toBe(`${path}#messages`);
  expect(await written.text()).toContain('id="messages"');
  const expected = ['Sõnum Hele Handler 14. detsember 2026 kell 10:30 Mis brauserit sa kasutad? Ja mis seadmes?'];
  expect(await messagesIn(handler, path)).toEqual(expected);
  expect(await messagesIn(operator, path)).toEqual(expected);

  expect(app.outbox.emails).toHaveLength(before + 1);
  const email = app.outbox.last();
  expect(email.to).toBe(mari);
  expect(email.language).toBe('et');
  expect(email.subject).toBe('Uus sõnum sinu pöördumise kohta [Kiire]');
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.text).toContain('Tere, Mari Maasikas!');
  expect(email.text).toContain('Hele Handler kirjutas');
  expect(email.text).toContain('Mis brauserit sa kasutad? Ja mis seadmes?');
  expect(email.html).toMatch(/Mis brauserit sa kasutad\?\r?\nJa mis seadmes\?/);
  expect(email.text).toContain('Ava oma pöördumine');
  expect(email.text).toContain('Kui tahad meile kirjutada, kasuta nuppu: ära vasta sellele kirjale.');
  expect(email.links).toEqual([requestPageLink(app)]);

  // The handler's own message does not move the request.
  expect(await statusOf(handler, path)).toBe('Teha');
});

test('the email is in the request’s language, whatever the handler’s is', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await app.browser().post('/request?lang=en', {
    name: 'Mary Strawberry',
    email: 'mary@example.com',
    topic: 'website',
    priority: 'minor',
    description: 'The calendar does not open.',
  });
  await app.browser().get(app.outbox.to('mary@example.com')[0]!.links[0]!);
  const path = newestRequestPath(app);
  await assignRequest(operator, path, 'Hele Handler');

  await writeMessage(handler, path, 'Which browser do you use?');

  const email = app.outbox.last();
  expect(email.to).toBe('mary@example.com');
  expect(email.language).toBe('en');
  expect(email.subject).toBe('New message on your request [Normal]');
  expect(email.text).toContain('Hello Mary Strawberry,');
  expect(email.text).toContain('Hele Handler wrote');
  expect(email.text).toContain('Open your request');
  expect(email.text).toContain('To write to us, use the button rather than Reply.');
});

test('an operator writes on a New request, signed with their own display name; of several operators the one who writes signs', async () => {
  const app = startApp();
  const olevBrowser = await signedInOperator(app);
  await createOperator(app, { email: 'operator.oie@example.com', displayName: 'Oie Operaator' });
  const oie = app.browser();
  await signIn(app, oie, 'operator.oie@example.com');
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  const link = requestPageLink(app);

  await writeMessage(oie, path, 'Kas viga on ka telefonis?');
  expect(app.outbox.last().to).toBe(mari);
  expect(app.outbox.last().text).toContain('Oie Operaator kirjutas');
  expect(app.outbox.last().text).not.toContain('Olev');

  app.clock.advance({ minutes: 5 });
  await writeMessage(olevBrowser, path, 'Ja mis kell see juhtus?');
  expect(app.outbox.last().text).toContain('Olev Operaator kirjutas');

  expect(await messagesOnRequestPage(app.browser(), link)).toEqual([
    'Oie Operaator 14. detsember 2026 kell 10:00 Kas viga on ka telefonis?',
    'Olev Operaator 14. detsember 2026 kell 10:05 Ja mis kell see juhtus?',
  ]);
  expect(await statusOf(olevBrowser, path)).toBe('Uus');
});

test('an operator’s message on an assigned request is signed with the handler’s name for the requester, and staff see who wrote it', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const link = requestPageLink(app);

  expect(await (await operator.get(path)).text()).toContain('Pöörduja näeb allkirjana: Hele Handler');
  expect(await (await handler.get(path)).text()).not.toContain('Pöörduja näeb allkirjana');

  await writeMessage(operator, path, 'Vaatame selle sel nädalal üle.');

  const email = app.outbox.last();
  expect(email.to).toBe(mari);
  expect(email.text).toContain('Hele Handler kirjutas');
  expect(email.text).not.toContain('Olev');

  const page = await (await app.browser().get(link)).text();
  expect(page).toContain('Hele Handler');
  expect(page).not.toContain('Olev');
  expect(await messagesOnRequestPage(app.browser(), link)).toEqual([
    'Hele Handler 14. detsember 2026 kell 10:00 Vaatame selle sel nädalal üle.',
  ]);

  const expected = ['Sõnum Olev Operaator (allkirjaga Hele Handler) 14. detsember 2026 kell 10:00 Vaatame selle sel nädalal üle.'];
  expect(await messagesIn(handler, path)).toEqual(expected);
  expect(await messagesIn(operator, path)).toEqual(expected);
});

test('a message keeps the name it was signed with after the request is assigned', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  await writeMessage(operator, path, 'Annan selle Hele kätte.');
  await assignRequest(operator, path, 'Hele Handler');
  app.clock.advance({ hours: 1 });
  await writeMessage(handler, path, 'Tere, võtsin üle.');

  expect(await messagesOnRequestPage(app.browser(), requestPageLink(app))).toEqual([
    'Olev Operaator 14. detsember 2026 kell 10:00 Annan selle Hele kätte.',
    'Hele Handler 14. detsember 2026 kell 11:00 Tere, võtsin üle.',
  ]);
  expect(await messagesIn(handler, path)).toEqual([
    'Sõnum Olev Operaator 14. detsember 2026 kell 10:00 Annan selle Hele kätte.',
    'Sõnum Hele Handler 14. detsember 2026 kell 11:00 Tere, võtsin üle.',
  ]);
});

test('a form sent twice saves one message and sends one email', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  const view = await (await handler.get(path)).text();
  const after = view.match(/<input type="hidden" name="after" value="([^"]*)"/)?.[1];
  expect(after).toBeDefined();
  const before = app.outbox.emails.length;

  const first = await handler.post(`${path}/messages`, { after: after!, message: 'Kirjutan üks kord.' });
  const second = await handler.post(`${path}/messages`, { after: after!, message: 'Kirjutan üks kord.' });

  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(handler.location).toBe(`${path}#messages`);
  expect(await messagesIn(handler, path)).toHaveLength(1);
  expect(app.outbox.emails).toHaveLength(before + 1);

  // The same words from a fresh form are a new message.
  await writeMessage(handler, path, 'Kirjutan üks kord.');
  expect(await messagesIn(handler, path)).toHaveLength(2);
  expect(app.outbox.emails).toHaveLength(before + 2);
});

test('a message that looks like HTML is shown as text, in the pages and in the email', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);

  await writeMessage(handler, path, '<script>alert(1)</script> <b>paks</b>');

  const view = await (await handler.get(path)).text();
  const page = await (await app.browser().get(requestPageLink(app))).text();
  const email = app.outbox.last().html;
  for (const html of [view, page, email]) {
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<b>paks</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  }
});

// Told apart from notes

test('staff see messages and notes in one conversation, each with its own label', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  await handler.post(`${path}/notes`, { note: 'Sisemine: helistasin.' });
  await writeMessage(handler, path, 'Avalik: proovi uuesti.');

  const html = await (await handler.get(path)).text();
  const conversation = html.match(/<section class="request-view-section request-view-conversation">[\s\S]*?<\/section>/)?.[0] ?? '';

  expect(conversation).toContain('<h2>Sõnumid ja märkused</h2>');
  expect(conversation).toMatch(/<li class="conversation-entry message">\s*<p class="conversation-meta">\s*<span class="conversation-kind">Sõnum<\/span>/);
  expect(conversation).toMatch(/<li class="conversation-entry note">\s*<p class="conversation-meta">\s*<span class="conversation-kind">Märkus \(sisemine\)<\/span>/);
  expect(conversation).toContain('Avalik: proovi uuesti.');
  expect(conversation).toContain('Sisemine: helistasin.');
  expect(conversation).toContain('Sõnumeid näeb ka pöörduja ja ta saab iga sõnumi kohta e-kirja.');
  expect(conversation).toContain(`action="${path}/messages"`);
  expect(conversation).toContain(`action="${path}/notes"`);
});

test('a note still sends the requester nothing, and never reaches the request page, when the request also has a message', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  await writeMessage(handler, path, 'Avalik sõnum.');
  const emails = app.outbox.emails.length;

  await handler.post(`${path}/notes`, { note: 'Ainult meile: liige on juhatuses.' });

  expect(app.outbox.emails).toHaveLength(emails);
  const page = await (await app.browser().get(requestPageLink(app))).text();
  expect(page).toContain('Avalik sõnum.');
  expect(page).not.toContain('Ainult meile');
  expect(page).not.toContain('Märkus');
});

test('messages are in the reader’s language in the request view', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: 'en' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  await writeMessage(operator, path, 'Tere.');

  expect(await messagesIn(handler, path)).toEqual(['Message Olev Operaator (signed as Hele Handler) 14 December 2026 at 10:00 Tere.']);
  expect(await (await handler.get(path)).text()).toContain('Send message');
});

// Deleting

test('a request with messages from both sides can still be deleted through the delete page', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const link = requestPageLink(app);
  await writeMessage(handler, path, 'Sõnum enne kustutamist.');
  await writeOnRequestPage(app.browser(), link, 'Pöörduja sõnum enne kustutamist.');

  const ask = await (await operator.get(`${path}/delete`)).text();
  const action = ask.match(/<form method="post" action="([^"]*\/delete)"/)?.[1];
  expect(action).toBe(`${path}/delete`);
  const deleted = await operator.post(action!);

  expect(deleted.status).toBe(200);
  expect(operator.location).toBe('/triage');
  expect((await operator.get(path)).status).toBe(404);
  expect((await app.browser().get(link)).status).toBe(404);
  expect((await app.browser().post(`${new URL(link).pathname}/messages`, { message: 'Kas keegi on seal?' })).status).toBe(404);
});
