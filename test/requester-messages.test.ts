import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { assignRequest, newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { boardCards } from './support/board.js';
import { messagesIn, messagesOnRequestPage, requestPageLink, writeMessage, writeOnRequestPage } from './support/messages.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { createOperator, deactivate, signedInHandler, signedInOperator } from './support/staff.js';

/**
 * Messages from the requester's side: the request page lists them and has
 * a box to write one; a requester message emails whoever holds the request
 * and brings a Waiting or Done request back to To do.
 */

const hele = 'handler.hele@example.com';
const olev = 'operator.olev@example.com';
const mari = 'mari@example.com';

async function setUp(app: TestApp, fields: Parameters<typeof sendAssignedRequest>[3] = {}, handlerLanguage: 'et' | 'en' = 'et') {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: handlerLanguage });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', fields);
  return { operator, handler, path, link: requestPageLink(app) };
}

/** The status shown in the request view. */
async function statusOf(browser: Browser, path: string): Promise<string | undefined> {
  const html = await (await browser.get(path)).text();
  return html.match(/<p class="request-status">[^<]*<strong>([^<]*)<\/strong>/)?.[1];
}

/** The status history in the request view, one line per change. */
async function historyOf(browser: Browser, path: string): Promise<string[]> {
  const html = await (await browser.get(path)).text();
  return [...html.matchAll(/<li class="status-history-entry">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(),
  );
}

// What is refused

test('a message posted to an unknown secret gets the usual not-found page and saves nothing', async () => {
  const app = startApp();
  const { operator, path, link } = await setUp(app);
  const secret = new URL(link).pathname.slice('/r/'.length);
  const emails = app.outbox.emails.length;
  const visitor = app.browser();
  const notFound = await (await visitor.get('/r/short')).text();

  const wrong = `/r/${secret.slice(0, -1)}${secret.endsWith('A') ? 'B' : 'A'}`;
  for (const address of [wrong, '/r/short', `/r/${'x'.repeat(43)}`]) {
    const posted = await visitor.post(`${address}/messages`, { message: 'Kas keegi on seal?' });
    expect(posted.status).toBe(404);
    expect(posted.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(posted.headers.get('Cache-Control')).toBe('no-store');
    const html = await posted.text();
    expect(html).toContain('Lehte ei leitud');
    expect(html).not.toContain('Mari Maasikas');
    expect(html.replace(/href="[^"]*\?lang=en"/, '')).toBe(notFound.replace(/href="[^"]*\?lang=en"/, ''));
  }

  expect(await messagesIn(operator, path)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('a message posted to an Unconfirmed request is refused, and does not confirm it', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const link = await sendRequest(app);
  const emails = app.outbox.emails.length;

  const posted = await app.browser().post(`${new URL(link).pathname}/messages`, { message: 'Kirjutan enne kinnitamist.' });

  expect(posted.status).toBe(404);
  expect(await posted.text()).toContain('Lehte ei leitud');
  // No operator email: it is still Unconfirmed.
  expect(app.outbox.emails).toHaveLength(emails);
  expect(app.outbox.to(olev).filter((email) => email.subject.startsWith('Uus'))).toEqual([]);

  // The real link, opened later, confirms it then, and nothing was saved.
  app.clock.advance({ days: 2 });
  const page = await (await app.browser().get(link)).text();
  expect(page).toContain('Kinnitatud 16. detsember 2026');
  expect(page).not.toContain('Kirjutan enne kinnitamist.');
  expect(await messagesIn(operator, newestRequestPath(app))).toEqual([]);
});

test('an empty or too long message is refused on the request page, with a clear error and what was typed kept', async () => {
  const app = startApp();
  const { handler, path, link } = await setUp(app);
  const requester = app.browser();
  const action = `${new URL(link).pathname}/messages`;
  const emails = app.outbox.emails.length;

  const empty = await requester.post(action, { message: '   \n ' });
  expect(empty.status).toBe(422);
  expect(await empty.text()).toContain('Sõnum on tühi: kirjuta midagi.');

  const long = 'Väga pikk sõnum. '.repeat(300);
  const tooLong = await requester.post(action, { message: long });
  const html = await tooLong.text();
  expect(tooLong.status).toBe(422);
  expect(tooLong.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(tooLong.headers.get('X-Robots-Tag')).toBe('noindex');
  expect(tooLong.headers.get('Cache-Control')).toBe('no-store');
  expect(html).toContain('Sõnum on liiga pikk: kuni 5000 märki.');
  expect(html).toContain(long);
  expect(html).toContain(`action="${action}"`);
  // Still the request page: what was sent is there too.
  expect(html).toContain('Mari Maasikas');

  // The language link on the refused page leads back to the request page, in that language.
  const languageLink = html.match(/href="([^"]*\?lang=en)"/)?.[1];
  expect(languageLink).toBe(`${action}?lang=en`);
  const english = await requester.get(languageLink!);
  expect(english.status).toBe(200);
  expect(requester.location).toBe(`${new URL(link).pathname}?lang=en`);
  expect(english.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(await english.text()).toContain('Write a message');

  expect(await messagesIn(handler, path)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

// The request page

test('the request page lists all messages in order with who wrote each, has a box to write one, and never shows a note', async () => {
  const app = startApp();
  const { operator, handler, path, link } = await setUp(app);
  const requester = app.browser();

  const empty = await (await requester.get(link)).text();
  expect(empty).toContain('Sõnumeid veel pole.');
  expect(empty).toContain(`<form method="post" action="${new URL(link).pathname}/messages"`);
  expect(empty).toContain('<textarea');

  await writeMessage(handler, path, 'Mis brauserit sa kasutad?');
  await operator.post(`${path}/notes`, { note: 'Ainult meile: liige on juhatuses.' });
  app.clock.advance({ hours: 1 });
  const written = await writeOnRequestPage(requester, link, '  Firefoxi.\nTelefonis sama viga.  ');
  app.clock.advance({ hours: 1 });
  await writeMessage(handler, path, 'Aitäh, vaatan.');

  expect(written.status).toBe(200);
  // The browser lands on the messages, below the request itself.
  expect(requester.location).toBe(`${new URL(link).pathname}#messages`);
  expect(await written.text()).toContain('id="messages"');
  expect(written.headers.get('Referrer-Policy')).toBe('no-referrer');
  expect(await messagesOnRequestPage(requester, link)).toEqual([
    'Hele Handler 14. detsember 2026 kell 10:00 Mis brauserit sa kasutad?',
    'Mari Maasikas (sina) 14. detsember 2026 kell 11:00 Firefoxi. Telefonis sama viga.',
    'Hele Handler 14. detsember 2026 kell 12:00 Aitäh, vaatan.',
  ]);
  const page = await (await requester.get(link)).text();
  expect(page).toMatch(/Firefoxi\.\r?\nTelefonis sama viga\./);
  expect(page).not.toContain('Ainult meile');
  expect(page).not.toContain('Märkus');
  expect(page).not.toContain('Olev');
  expect(page).not.toMatch(/(src|href|action)="(https?:)?\/\//);

  // Staff see the same three, with the requester's marked.
  expect(await messagesIn(handler, path)).toEqual([
    'Sõnum Hele Handler 14. detsember 2026 kell 10:00 Mis brauserit sa kasutad?',
    'Sõnum Mari Maasikas (pöörduja) 14. detsember 2026 kell 11:00 Firefoxi. Telefonis sama viga.',
    'Sõnum Hele Handler 14. detsember 2026 kell 12:00 Aitäh, vaatan.',
  ]);
});

test('the request page is the same each time it is opened, and in the request’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  await writeMessage(operator, path, 'Tere.');
  const link = requestPageLink(app);

  const first = await (await app.browser().get(link)).text();
  expect(await (await app.browser().get(link)).text()).toBe(first);

  const english = await (await app.browser().get(`${new URL(link).pathname}?lang=en`)).text();
  expect(english).toContain('Messages');
  expect(english).toContain('Send message');
  expect(english).toContain('14 December 2026 at 10:00');
});

test('a requester’s message that looks like HTML is shown as text, in the pages and in the email', async () => {
  const app = startApp();
  const { handler, path, link } = await setUp(app);

  await writeOnRequestPage(app.browser(), link, '<script>alert(1)</script> <b>paks</b>');

  const view = await (await handler.get(path)).text();
  const page = await (await app.browser().get(link)).text();
  const email = app.outbox.last().html;
  for (const html of [view, page, email]) {
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).not.toContain('<b>paks</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  }
});

test('a request page form sent twice saves one message and sends one email', async () => {
  const app = startApp();
  const { handler, path, link } = await setUp(app);
  const requester = app.browser();
  const action = `${new URL(link).pathname}/messages`;
  const page = await (await requester.get(link)).text();
  const after = page.match(/<input type="hidden" name="after" value="([^"]*)"/)?.[1];
  expect(after).toBeDefined();
  const before = app.outbox.emails.length;

  await requester.post(action, { after: after!, message: 'Ikka ei tööta.' });
  const second = await requester.post(action, { after: after!, message: 'Ikka ei tööta.' });

  expect(second.status).toBe(200);
  expect(await messagesIn(handler, path)).toHaveLength(1);
  expect(app.outbox.emails).toHaveLength(before + 1);

  await writeOnRequestPage(requester, link, 'Ikka ei tööta.');
  expect(await messagesIn(handler, path)).toHaveLength(2);
  expect(app.outbox.emails).toHaveLength(before + 2);
});

// Who is emailed

test('a requester message emails the assigned handler, in the handler’s language, and nobody else', async () => {
  const app = startApp();
  const { path, link } = await setUp(app, { priority: 'urgent' }, 'en');
  const before = app.outbox.emails.length;

  await writeOnRequestPage(app.browser(), link, 'Firefoxi.\nTelefonis sama viga.');

  expect(app.outbox.emails).toHaveLength(before + 1);
  const email = app.outbox.last();
  expect(email.to).toBe(hele);
  expect(email.language).toBe('en');
  expect(email.subject).toBe('New message from the requester [Urgent]: Website');
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.text).toContain('Mari Maasikas wrote');
  expect(email.text).toContain('Firefoxi. Telefonis sama viga.');
  expect(email.html).toMatch(/Firefoxi\.\r?\nTelefonis sama viga\./);
  expect(email.links).toEqual([`https://murekast.example.com${path}`]);
  // Nothing in it leads to the requester's own page.
  expect(email.html).not.toContain('/r/');
});

test('a requester message on a New request emails every active operator, each in their language', async () => {
  const app = startApp();
  await signedInOperator(app);
  await createOperator(app, { email: 'operator.oie@example.com', displayName: 'Oie Operaator', language: 'en' });
  await createOperator(app, { email: 'operator.lahkunud@example.com', displayName: 'Lahkunud Leo' });
  await deactivate('operator.lahkunud@example.com');
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await sendConfirmedRequest(app, { priority: 'minor' });
  const path = newestRequestPath(app);
  const before = app.outbox.emails.length;

  await writeOnRequestPage(app.browser(), requestPageLink(app), 'Unustasin öelda: viga on ka telefonis.');

  const sent = app.outbox.emails.slice(before);
  expect(sent.map((email) => email.to).sort()).toEqual(['operator.oie@example.com', olev]);
  const toOlev = sent.find((email) => email.to === olev)!;
  const toOie = sent.find((email) => email.to === 'operator.oie@example.com')!;
  expect(toOlev.language).toBe('et');
  expect(toOlev.subject).toBe('Uus sõnum pöördujalt [Tavaline]: Veebileht');
  expect(toOlev.text).toContain('Mari Maasikas kirjutas');
  expect(toOlev.text).toContain('Unustasin öelda: viga on ka telefonis.');
  expect(toOlev.links).toEqual([`https://murekast.example.com${path}`]);
  expect(toOie.language).toBe('en');
  expect(toOie.subject).toBe('New message from the requester [Normal]: Website');
});

// Reopening

test('a requester message on a Waiting request moves it to To do for the same handler, with the time recorded', async () => {
  const app = startApp();
  const { operator, handler, path, link } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'waiting', note: '' });
  expect(await statusOf(handler, path)).toBe('Ootel');
  const before = app.outbox.emails.length;
  app.clock.advance({ hours: 3 });

  await writeOnRequestPage(app.browser(), link, 'Nüüd sain parooli kätte.');

  expect(await statusOf(handler, path)).toBe('Teha');
  expect(await boardCards(handler, 'todo')).toHaveLength(1);
  expect(await boardCards(handler, 'waiting')).toEqual([]);
  expect(await historyOf(operator, path)).toEqual([
    'Teha 14. detsember 2026 kell 10:00, Olev Operaator',
    'Ootel 14. detsember 2026 kell 10:00, Hele Handler',
    'Teha 14. detsember 2026 kell 13:00',
  ]);

  // One email, to the handler; none to the requester.
  expect(app.outbox.emails).toHaveLength(before + 1);
  expect(app.outbox.last().to).toBe(hele);
  expect(app.outbox.last().text).toContain('Pöördumine on nüüd jälle olekus „Teha“.');
  expect(await (await app.browser().get(link)).text()).toContain('Teha');
});

test('a requester message on a Done request moves it to To do for the same handler, and sends no Done email', async () => {
  const app = startApp();
  const { handler, path, link } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Parandatud.' });
  const mailsToMari = app.outbox.to(mari).length;
  const before = app.outbox.emails.length;
  app.clock.advance({ days: 1 });

  await writeOnRequestPage(app.browser(), link, 'Ikka ei tööta.');

  expect(await statusOf(handler, path)).toBe('Teha');
  expect(await boardCards(handler, 'todo')).toHaveLength(1);
  expect(await boardCards(handler, 'done')).toEqual([]);
  expect((await historyOf(handler, path)).at(-1)).toBe('Teha 15. detsember 2026 kell 10:00');
  expect(app.outbox.emails).toHaveLength(before + 1);
  expect(app.outbox.last().to).toBe(hele);
  expect(app.outbox.to(mari)).toHaveLength(mailsToMari);
});

test('a requester message on a To do or In progress request changes nothing but still emails the handler', async () => {
  const app = startApp();
  const { handler, path, link } = await setUp(app);
  const requester = app.browser();

  await writeOnRequestPage(requester, link, 'Esimene.');
  expect(await statusOf(handler, path)).toBe('Teha');
  expect(await historyOf(handler, path)).toHaveLength(1);

  await handler.post(`${path}/status`, { status: 'in_progress', note: '' });
  const before = app.outbox.emails.length;
  await writeOnRequestPage(requester, link, 'Teine.');

  expect(await statusOf(handler, path)).toBe('Töös');
  expect(await historyOf(handler, path)).toHaveLength(2);
  expect(app.outbox.emails).toHaveLength(before + 1);
  expect(app.outbox.last().to).toBe(hele);
  expect(app.outbox.last().text).not.toContain('jälle olekus');
});

test('a requester message on a New request leaves it New', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);

  await writeOnRequestPage(app.browser(), requestPageLink(app), 'Lisan veel.');

  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await messagesIn(operator, path)).toEqual(['Sõnum Mari Maasikas (pöörduja) 14. detsember 2026 kell 10:00 Lisan veel.']);
});

test('a requester message on an unassigned request emails the operators and leaves it New', async () => {
  const app = startApp();
  const { operator, handler, path, link } = await setUp(app);
  await handler.post(`${path}/unassign`, { note: 'Pole minu teema.' });
  expect(await statusOf(operator, path)).toBe('Uus');
  const before = app.outbox.emails.length;

  await writeOnRequestPage(app.browser(), link, 'Kas keegi tegeleb sellega?');

  const sent = app.outbox.emails.slice(before);
  expect(sent.map((email) => email.to)).toEqual([olev]);
  expect(sent[0]!.text).not.toContain('jälle olekus');
  expect(await statusOf(operator, path)).toBe('Uus');
  // The note written when unassigning stays internal.
  expect(await (await app.browser().get(link)).text()).not.toContain('Pole minu teema.');
});

test('when the handler of a Done request has been deactivated, the requester’s message returns it to the triage list and emails the operators', async () => {
  const app = startApp();
  const { operator, handler, path, link } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Parandatud.' });
  app.clock.advance({ days: 1 });
  await deactivate(hele);
  // A deactivation leaves a Done request where it is.
  expect(await statusOf(operator, path)).toBe('Tehtud');
  const before = app.outbox.emails.length;
  app.clock.advance({ days: 1 });

  await writeOnRequestPage(app.browser(), link, 'Ikka ei tööta.');

  // Not To do under an account that is gone: New, unassigned, marked as unassigned from it.
  expect(await statusOf(operator, path)).toBe('Uus');
  expect((await historyOf(operator, path)).at(-1)).toBe('Uus 16. detsember 2026 kell 10:00');
  const triage = await (await operator.get('/triage')).text();
  const unassigned = triage.match(/<section class="triage-section" id="unassigned"[\s\S]*?<\/section>/)?.[0] ?? '';
  expect(unassigned).toContain('Mari Maasikas');
  expect(unassigned.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).toContain('Määramine tühistati, sest konto deaktiveeriti: Hele Handler');

  const sent = app.outbox.emails.slice(before);
  expect(sent.map((email) => email.to)).toEqual([olev]);
  expect(sent[0]!.subject).toBe('Uus sõnum pöördujalt [Oluline]: Veebileht');
  expect(sent[0]!.text).toContain('Pöördumine on nüüd jälle olekus „Uus“.');
  expect(sent[0]!.links).toEqual([`https://murekast.example.com${path}`]);

  // It can be assigned again, and the new handler's messages carry their own name.
  const tiit = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await assignRequest(operator, path, 'Teine Tiit');
  await writeMessage(tiit, path, 'Tere, vaatan uuesti.');
  expect(app.outbox.last().text).toContain('Teine Tiit kirjutas');
});
