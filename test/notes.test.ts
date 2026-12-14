import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { sendConfirmedRequest } from './support/requests.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

const hele = 'handler.hele@example.com';
const mari = 'mari@example.com';

/** The notes in the request view, each as one line: label, author, time, text. */
async function notesIn(browser: Browser, path: string): Promise<string[]> {
  const html = await (await browser.get(path)).text();
  return [...html.matchAll(/<li class="conversation-entry note">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

async function setUp(app: TestApp) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  return { operator, handler, path };
}

// Who may not

test('a handler cannot add a note to someone else’s request, even by posting the form directly', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });

  const posted = await other.post(`${path}/notes`, { note: 'Võõras märkus.' });

  expect(posted.status).toBe(404);
  expect(await posted.text()).toContain('Pöördumist ei leitud');
  expect(await notesIn(operator, path)).toEqual([]);
});

test('a handler cannot add a note to a New request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);

  expect((await handler.post(`${path}/notes`, { note: 'Proov.' })).status).toBe(404);
  expect(await notesIn(operator, path)).toEqual([]);
});

test('someone not signed in cannot add a note', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);

  const posted = await app.browser().post(`${path}/notes`, { note: 'Anonüümne.' });

  expect(await posted.text()).toContain('action="/sign-in"');
  expect(await notesIn(operator, path)).toEqual([]);
});

test('an empty or too long note is refused, and what was typed is kept', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  const empty = await handler.post(`${path}/notes`, { note: '  \n ' });
  expect(empty.status).toBe(422);
  expect(await empty.text()).toContain('Märkus on tühi');

  const long = 'Väga pikk märkus. '.repeat(300);
  const tooLong = await handler.post(`${path}/notes`, { note: long });
  const html = await tooLong.text();
  expect(tooLong.status).toBe(422);
  expect(html).toContain('Märkus on liiga pikk: kuni 5000 märki.');
  expect(html).toContain(long);
  expect(html).toContain(`action="${path}/notes"`);

  expect(await notesIn(operator, path)).toEqual([]);
});

// Who may

test('the handler adds a note and it shows its author and time', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  app.clock.advance({ minutes: 30 });

  const added = await handler.post(`${path}/notes`, { note: '  Helistasin, ei vastanud.\nProovin homme.  ' });

  expect(added.status).toBe(200);
  // The browser lands on the notes, far down the page, not on its top.
  expect(handler.location).toBe(`${path}#notes`);
  expect(await added.text()).toContain('id="notes"');
  const expected = ['Märkus (sisemine) Hele Handler 14. detsember 2026 kell 10:30 Helistasin, ei vastanud. Proovin homme.'];
  expect(await notesIn(handler, path)).toEqual(expected);
  expect(await notesIn(operator, path)).toEqual(expected);
  expect(await (await handler.get(path)).text()).toMatch(/Helistasin, ei vastanud\.\r?\nProovin homme\./);
});

test('any operator can add a note, and notes are listed oldest first', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  await handler.post(`${path}/notes`, { note: 'Esimene.' });
  app.clock.advance({ hours: 2 });
  await operator.post(`${path}/notes`, { note: 'Teine.' });

  expect(await notesIn(handler, path)).toEqual([
    'Märkus (sisemine) Hele Handler 14. detsember 2026 kell 10:00 Esimene.',
    'Märkus (sisemine) Olev Operaator 14. detsember 2026 kell 12:00 Teine.',
  ]);
});

test('an operator can note a New request too', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);

  await operator.post(`${path}/notes`, { note: 'Küsin Helelt.' });

  expect(await notesIn(operator, path)).toEqual(['Märkus (sisemine) Olev Operaator 14. detsember 2026 kell 10:00 Küsin Helelt.']);
});

test('a note sends no email to anyone', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  const emails = app.outbox.emails.length;

  await handler.post(`${path}/notes`, { note: 'Vaikne märkus.' });

  expect(app.outbox.emails).toHaveLength(emails);
});

test('a note that looks like HTML is shown as text', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);

  await handler.post(`${path}/notes`, { note: '<script>alert(1)</script>' });
  const html = await (await handler.get(path)).text();

  expect(html).not.toContain('<script>alert(1)</script>');
  expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
});

test('notes are in the conversation, labelled as internal so they never pass for a message', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  await handler.post(`${path}/notes`, { note: 'Sisemine.' });

  const html = await (await handler.get(path)).text();
  const conversation = html.match(/<section class="request-view-section request-view-conversation">[\s\S]*?<\/section>/)?.[0] ?? '';

  expect(conversation).toContain('<li class="conversation-entry note">');
  expect(conversation).toContain('Märkus (sisemine)');
  expect(conversation).toContain('Märkusi näevad ainult käsitlejad ja operaatorid, pöörduja mitte kunagi.');
  expect(conversation).toContain(`action="${path}/notes"`);
});

test('the request page never shows notes', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  await handler.post(`${path}/notes`, { note: 'Ainult meile: pöörduja on juhatuse liige.' });

  const page = await (await app.browser().get(app.outbox.to(mari)[0]!.links[0]!)).text();

  expect(page).toContain('Mari Maasikas');
  expect(page).not.toContain('Ainult meile');
  expect(page).not.toContain('Hele Handler');
  expect(page).not.toContain('Märkus');
});

test('a request with notes and status changes can still be deleted through the delete page', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/notes`, { note: 'Märkus enne kustutamist.' });
  await handler.post(`${path}/status`, { status: 'done', note: 'Valmis.' });

  const ask = await (await operator.get(`${path}/delete`)).text();
  const action = ask.match(/<form method="post" action="([^"]*\/delete)"/)?.[1];
  expect(action).toBe(`${path}/delete`);
  const deleted = await operator.post(action!);

  expect(deleted.status).toBe(200);
  expect(operator.location).toBe('/triage');
  expect((await operator.get(path)).status).toBe(404);
  expect((await app.browser().get(app.outbox.to(mari)[0]!.links[0]!)).status).toBe(404);
});

test('notes are in the reader’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: 'en' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  await operator.post(`${path}/notes`, { note: 'Tere.' });

  expect(await notesIn(handler, path)).toEqual(['Note (internal) Olev Operaator 14 December 2026 at 10:00 Tere.']);
  expect(await (await handler.get(path)).text()).toContain('Add note');
});
