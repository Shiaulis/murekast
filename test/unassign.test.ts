import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { assignRequest, handlerChoice, newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { board, boardCards } from './support/board.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { createOperator, deactivate, signedInHandler, signedInOperator, signIn } from './support/staff.js';

const hele = 'handler.hele@example.com';
const mari = 'mari@example.com';

/** The status shown in the request view. */
async function statusOf(browser: Browser, path: string): Promise<string | undefined> {
  const html = await (await browser.get(path)).text();
  return html.match(/<p class="request-status">[^<]*<strong>([^<]*)<\/strong>/)?.[1];
}

/** The status history in the request view, one line per change. */
async function historyOf(browser: Browser, path: string): Promise<string[]> {
  const html = await (await browser.get(path)).text();
  return [...html.matchAll(/<li class="status-history-entry">([\s\S]*?)<\/li>/g)].map((entry) => plain(entry[1]!));
}

/** The rows of one section of the triage list, as a reader sees them: one line of text each. */
async function triageRows(operator: Browser, section: 'unassigned' | 'new'): Promise<string[]> {
  const html = await (await operator.get('/triage')).text();
  const found = html.match(new RegExp(`<section class="triage-section" id="${section}"[\\s\\S]*?</section>`))?.[0] ?? '';
  return [...found.matchAll(/<tr class="triage-row">([\s\S]*?)<\/tr>/g)].map((row) => plain(row[1]!));
}

function plain(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}

async function setUp(app: TestApp, fields: Parameters<typeof sendAssignedRequest>[3] = {}) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', fields);
  return { operator, handler, path };
}

// Unassigning: who may not

test('a handler cannot unassign someone else’s request, even by posting the form directly', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  const emails = app.outbox.emails.length;

  const posted = await other.post(`${path}/unassign`);
  expect(posted.status).toBe(404);
  expect(await posted.text()).toContain('Pöördumist ei leitud');

  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await triageRows(operator, 'unassigned')).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('someone not signed in cannot unassign a request', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);

  const posted = await app.browser().post(`${path}/unassign`);

  expect(await posted.text()).toContain('action="/sign-in"');
  expect(await statusOf(operator, path)).toBe('Teha');
});

test('a Done request cannot be unassigned', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Valmis.' });

  expect(await (await handler.get(path)).text()).not.toContain(`action="${path}/unassign"`);
  const posted = await handler.post(`${path}/unassign`);

  expect(posted.status).toBe(409);
  expect(await posted.text()).toContain('Tehtud pöördumise määramist ei saa tühistada.');
  expect(await statusOf(operator, path)).toBe('Tehtud');
  expect(await boardCards(handler, 'done')).toHaveLength(1);
});

test('a New or an Unconfirmed request cannot be unassigned, even by an operator posting directly', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { name: 'Uus Uku' });
  const newPath = newestRequestPath(app);
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  const unconfirmedPath = `/requests/${Number(newPath.split('/').at(-1)) + 1}`;

  for (const [path, before] of [
    [newPath, 'Uus'],
    [unconfirmedPath, 'Kinnitamata'],
  ] as const) {
    expect(await (await operator.get(path)).text()).not.toContain(`action="${path}/unassign"`);
    const posted = await operator.post(`${path}/unassign`);
    expect(posted.status).toBe(409);
    expect(await posted.text()).toContain('Pöördumine pole kellelegi määratud');
    expect(await statusOf(operator, path)).toBe(before);
  }
  expect(await triageRows(operator, 'unassigned')).toEqual([]);
});

test('a request that does not exist cannot be unassigned', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  for (const id of ['999', 'abc']) {
    expect((await operator.post(`/requests/${id}/unassign`)).status).toBe(404);
  }
});

// Unassigning

test('the handler unassigns their request, with no note to write: it becomes New, unassigned, with the change timestamped', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const emails = app.outbox.emails.length;
  const toHele = app.outbox.to(hele).length;
  const form = (await (await handler.get(path)).text()).match(/<form method="post" action="[^"]*\/unassign"[\s\S]*?<\/form>/)?.[0] ?? '';
  expect(form).toContain('Tühista määramine</button>');
  expect(form).not.toContain('<textarea');

  app.clock.advance({ hours: 1, minutes: 5 });
  const posted = await handler.post(`${path}/unassign`);

  expect(posted.status).toBe(200);
  expect(handler.location).toBe('/board');
  expect(await statusOf(operator, path)).toBe('Uus');
  const view = await (await operator.get(path)).text();
  expect(view).not.toContain('Käsitleja: Hele Handler');
  expect(view).toContain(`action="${path}/assign"`);
  expect(await historyOf(operator, path)).toEqual([
    'Teha 14. detsember 2026 kell 10:00, Olev Operaator',
    'Uus 14. detsember 2026 kell 11:05, Hele Handler',
  ]);
  // Only the operator hears of it; the handler and the requester get nothing.
  expect(app.outbox.emails).toHaveLength(emails + 1);
  expect(app.outbox.to('operator.olev@example.com').at(-1)!.subject).toBe('Pöördumise määramine tühistati [Oluline]: Veebileht');
  expect(app.outbox.to(hele)).toHaveLength(toHele);
});

test('unassigning adds nothing to the conversation, and the request page shows only that it is New', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const requestPage = app.outbox.to(mari)[0]!.links[0]!;

  await handler.post(`${path}/unassign`, { note: 'See on raamatupidamise teema.' });

  const view = await (await operator.get(path)).text();
  expect(view).not.toContain('conversation-entry note');
  expect(view).not.toContain('raamatupidamise');
  const page = await (await app.browser().get(requestPage)).text();
  expect(page).toContain('Olek: <strong>Uus</strong>');
  expect(page).not.toContain('raamatupidamise');
  expect(page).not.toContain('Hele Handler');
});

test('after unassigning, the handler no longer sees the request, on the board or by its address', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  await handler.post(`${path}/unassign`);

  expect((await board(handler)).flatMap((group) => group.cards)).toEqual([]);
  expect((await board(operator)).flatMap((group) => group.cards)).toEqual([]);
  const view = await handler.get(path);
  expect(view.status).toBe(404);
  expect(await view.text()).not.toContain('Mari Maasikas');
  expect((await handler.post(`${path}/notes`, { note: 'Veel üks.' })).status).toBe(404);
  expect((await handler.post(`${path}/status`, { status: 'in_progress', note: '' })).status).toBe(404);
  expect((await handler.post(`${path}/unassign`)).status).toBe(404);
  expect(await historyOf(operator, path)).toHaveLength(2);
});

test('a request can be unassigned from In progress and from Waiting', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'in_progress', note: '' });
  await handler.post(`${path}/unassign`);
  expect(await statusOf(operator, path)).toBe('Uus');

  await assignRequest(operator, path, 'Hele Handler');
  await handler.post(`${path}/status`, { status: 'waiting', note: '' });
  await handler.post(`${path}/unassign`);

  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await triageRows(operator, 'unassigned')).toHaveLength(1);
});

test('an operator holding a request they assigned to themselves can unassign it', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const path = await sendAssignedRequest(app, operator, 'Olev Operaator');
  const emails = app.outbox.emails.length;
  expect(await (await operator.get(path)).text()).toContain(`action="${path}/unassign"`);

  const posted = await operator.post(`${path}/unassign`);

  expect(posted.status).toBe(200);
  expect(operator.location).toBe(path);
  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Veebileht Oluline 0 päeva Määramise tühistas: Olev Operaator, 14. detsember 2026 kell 10:00',
  ]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('an operator unassigns a request a handler holds: it becomes New, unassigned, and the mark names the operator and the handler', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const emails = app.outbox.emails.length;
  const form = await (await operator.get(path)).text();
  expect(form).toContain(`<form method="post" action="${path}/unassign"`);
  expect(form).toContain('kaob käsitleja Hele Handler tahvlilt');
  expect(form).not.toContain('kaob sinu tahvlilt');

  app.clock.advance({ hours: 1 });
  const posted = await operator.post(`${path}/unassign`);

  expect(posted.status).toBe(200);
  expect(operator.location).toBe(path);
  expect(await statusOf(operator, path)).toBe('Uus');
  const view = await (await operator.get(path)).text();
  expect(view).not.toContain('Käsitleja: Hele Handler');
  expect(view).toContain(`action="${path}/assign"`);
  expect(view).not.toContain('conversation-entry note');
  expect(await historyOf(operator, path)).toEqual([
    'Teha 14. detsember 2026 kell 10:00, Olev Operaator',
    'Uus 14. detsember 2026 kell 11:00, Olev Operaator',
  ]);
  const mark = view.match(/<p class="request-action request-unassigned">[\s\S]*?<\/p>/)?.[0] ?? '';
  expect(plain(mark)).toBe('Määramise tühistas: Olev Operaator (käsitleja oli Hele Handler), 14. detsember 2026 kell 11:00');
  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Veebileht Oluline 0 päeva Määramise tühistas: Olev Operaator (käsitleja oli Hele Handler), 14. detsember 2026 kell 11:00',
  ]);
  expect(await boardCards(handler, 'todo')).toEqual([]);
  expect((await handler.get(path)).status).toBe(404);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('an operator can unassign a request a handler holds from In progress and from Waiting, but not from Done', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'in_progress', note: '' });
  expect((await operator.post(`${path}/unassign`)).status).toBe(200);
  expect(await statusOf(operator, path)).toBe('Uus');

  await assignRequest(operator, path, 'Hele Handler');
  await handler.post(`${path}/status`, { status: 'waiting', note: '' });
  expect((await operator.post(`${path}/unassign`)).status).toBe(200);
  expect(await statusOf(operator, path)).toBe('Uus');

  await assignRequest(operator, path, 'Hele Handler');
  await handler.post(`${path}/status`, { status: 'done', note: 'Valmis.' });
  expect(await (await operator.get(path)).text()).not.toContain(`action="${path}/unassign"`);
  const posted = await operator.post(`${path}/unassign`);
  expect(posted.status).toBe(409);
  expect(await statusOf(operator, path)).toBe('Tehtud');
  expect(await boardCards(handler, 'done')).toHaveLength(1);
});

test('an operator who reads English sees the form and the mark in English when unassigning someone else’s request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { language: 'en' });
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  const form = await (await operator.get(path)).text();
  expect(form).toContain('Unassign</button>');
  expect(form).toContain('leaves the board of Hele Handler');

  await operator.post(`${path}/unassign`);

  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Website Major 0 days Unassigned by Olev Operaator (the handler was Hele Handler), 14 December 2026 at 10:00',
  ]);
  expect(await (await operator.get(path)).text()).toContain('Unassigned by Olev Operaator (the handler was Hele Handler)');
});

// Telling the operators

test('every other active operator gets an email in their own language, with who unassigned it and a link; the one who unassigned gets none', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operator', language: 'en' });
  await createOperator(app, { email: 'olga@example.com', displayName: 'Olga Operaator' });
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', { priority: 'urgent' });
  const before = (address: string) => app.outbox.to(address).length;
  const counts = { olev: before('operator.olev@example.com'), oskar: before('oskar@example.com'), olga: before('olga@example.com'), hele: before(hele), mari: before(mari) };

  await operator.post(`${path}/unassign`);

  expect(app.outbox.to('operator.olev@example.com')).toHaveLength(counts.olev);
  expect(app.outbox.to(hele)).toHaveLength(counts.hele);
  expect(app.outbox.to(mari)).toHaveLength(counts.mari);
  const [toOlga, ...moreToOlga] = app.outbox.to('olga@example.com').slice(counts.olga);
  const [toOskar, ...moreToOskar] = app.outbox.to('oskar@example.com').slice(counts.oskar);
  expect(moreToOlga).toHaveLength(0);
  expect(moreToOskar).toHaveLength(0);

  expect(toOlga!.language).toBe('et');
  expect(toOlga!.subject).toBe('Pöördumise määramine tühistati [Kiire]: Veebileht');
  expect(toOlga!.text).toContain('Olev Operaator tühistas pöördumise määramise, käsitleja oli Hele Handler.');
  expect(toOlga!.text).toContain('Mari Maasikas');
  expect(toOlga!.links).toEqual([`https://murekast.example.com${path}`]);

  expect(toOskar!.language).toBe('en');
  expect(toOskar!.subject).toBe('A request was unassigned [Urgent]: Website');
  expect(toOskar!.text).toContain('Olev Operaator unassigned the request; the handler was Hele Handler.');
  expect(toOskar!.links).toEqual([`https://murekast.example.com${path}`]);

  const olga = app.browser();
  await signIn(app, olga, 'olga@example.com');
  expect((await olga.get(toOlga!.links[0]!)).status).toBe(200);
});

test('the email for a handler unassigning their own request says so', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);

  await handler.post(`${path}/unassign`);

  const email = app.outbox.to('operator.olev@example.com').at(-1)!;
  expect(email.text).toContain('Hele Handler tühistas oma pöördumise määramise.');
});

test('a deactivation sends each other active operator one email listing the unassigned requests', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app, { name: 'Teha Tiina' });
  await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operator', language: 'en' });
  const second = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Töös Tõnu' });
  const done = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Tehtud Tea' });
  await handler.post(`${done}/status`, { status: 'done', note: 'Parandatud.' });
  const toOskar = app.outbox.to('oskar@example.com').length;
  const toOlev = app.outbox.to('operator.olev@example.com').length;

  await deactivate(hele);

  expect(app.outbox.to('operator.olev@example.com')).toHaveLength(toOlev);
  const [email, ...more] = app.outbox.to('oskar@example.com').slice(toOskar);
  expect(more).toHaveLength(0);
  expect(email!.language).toBe('en');
  expect(email!.subject).toBe('2 requests unassigned: the account of Hele Handler was deactivated');
  expect(email!.text).toContain('Olev Operaator deactivated the account of Hele Handler.');
  expect(email!.text).toContain('Teha Tiina');
  expect(email!.text).toContain('Töös Tõnu');
  expect(email!.text).not.toContain('Tehtud Tea');
  expect(email!.links).toEqual([`https://murekast.example.com${path}`, `https://murekast.example.com${second}`]);
});

test('deactivating an account that holds no open requests sends no email', async () => {
  const app = startApp();
  await signedInOperator(app);
  await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operator' });
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const emails = app.outbox.emails.length;

  await deactivate(hele);

  expect(app.outbox.emails).toHaveLength(emails);
});

// The triage list

test('the triage list marks an unassigned request, says by whom and when', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app, { priority: 'urgent' });
  await sendConfirmedRequest(app, { name: 'Uus Uku', email: 'uku@example.com' });
  expect(await (await operator.get('/triage')).text()).not.toContain('id="unassigned"');

  app.clock.advance({ days: 2 });
  await handler.post(`${path}/unassign`);

  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Veebileht Kiire 2 päeva Määramise tühistas: Hele Handler, 16. detsember 2026 kell 10:00',
  ]);
  expect(await triageRows(operator, 'new')).toEqual(['Uus Uku Veebileht Oluline 2 päeva']);
  const html = await (await operator.get('/triage')).text();
  expect(html).toContain('Määramine tühistatud');
  expect(html).toContain(`<a href="${path}">Mari Maasikas</a>`);
  expect(html.indexOf('id="unassigned"')).toBeLessThan(html.indexOf('id="new"'));
});

test('the triage list shows the mark in English to an operator who reads English', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { language: 'en' });
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');

  await handler.post(`${path}/unassign`);

  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Website Major 0 days Unassigned by Hele Handler, 14 December 2026 at 10:00',
  ]);
  expect(await (await operator.get(path)).text()).toContain('Unassigned by Hele Handler');
  expect(await (await operator.get('/triage')).text()).toContain('<h2>Unassigned</h2>');
});

test('the request view tells the operator who unassigned a New request', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  await handler.post(`${path}/unassign`);

  const view = await (await operator.get(path)).text();
  const mark = view.match(/<p class="request-action request-unassigned">[\s\S]*?<\/p>/)?.[0] ?? '';
  expect(plain(mark)).toBe('Määramise tühistas: Hele Handler, 14. detsember 2026 kell 10:00');
});

test('a handler cannot open the triage list', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  await handler.post(`${path}/unassign`);

  expect((await handler.get('/triage')).status).toBe(403);
});

// Assigning again

test('an unassigned request is assigned again as usual, also to the same handler: the mark goes, the notes and history stay', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/notes`, { note: 'Arvasin, et pole minu.' });
  await handler.post(`${path}/unassign`);
  const toHele = app.outbox.to(hele).length;

  app.clock.advance({ hours: 2 });
  const assigned = await assignRequest(operator, path, 'Hele Handler');

  expect(assigned.status).toBe(200);
  expect(app.outbox.to(hele)).toHaveLength(toHele + 1);
  expect(await triageRows(operator, 'unassigned')).toEqual([]);
  expect(await triageRows(operator, 'new')).toEqual([]);
  expect(await (await operator.get('/triage')).text()).not.toContain('id="unassigned"');
  expect(await boardCards(handler, 'todo')).toHaveLength(1);
  const view = await (await handler.get(path)).text();
  expect(view).toContain('Arvasin, et pole minu.');
  expect(view).not.toContain('request-unassigned');
  expect(await historyOf(handler, path)).toEqual([
    'Teha 14. detsember 2026 kell 10:00, Olev Operaator',
    'Uus 14. detsember 2026 kell 10:00, Hele Handler',
    'Teha 14. detsember 2026 kell 12:00, Olev Operaator',
  ]);
});

test('a request unassigned twice shows who unassigned it last, and keeps every note', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const tiit = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await handler.post(`${path}/notes`, { note: 'Vaatasin üle.' });
  await handler.post(`${path}/unassign`);
  await assignRequest(operator, path, 'Teine Tiit');

  app.clock.advance({ hours: 1 });
  await tiit.post(`${path}/unassign`);

  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Veebileht Oluline 0 päeva Määramise tühistas: Teine Tiit, 14. detsember 2026 kell 11:00',
  ]);
  const view = await (await operator.get(path)).text();
  expect(view).toContain('Vaatasin üle.');
  expect((await handler.get(path)).status).toBe(404);
});

test('an unassigned request can still be deleted through the delete page', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/unassign`);

  const deleted = await operator.post(`${path}/delete`);

  expect(deleted.status).toBe(200);
  expect((await operator.get(path)).status).toBe(404);
  expect(await (await operator.get('/triage')).text()).not.toContain('id="unassigned"');
});

// Deactivation

test('deactivating a handler unassigns each of their requests that is not Done to New, unassigned, and keeps their Done ones', async () => {
  const app = startApp();
  const { operator, handler, path: todo } = await setUp(app, { name: 'Teha Tiina' });
  const inProgress = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Töös Tõnu' });
  const waiting = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Ootel Oskar' });
  const done = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Tehtud Tea' });
  await handler.post(`${inProgress}/status`, { status: 'in_progress', note: 'Helistasin pöördujale.' });
  await handler.post(`${waiting}/status`, { status: 'waiting', note: '' });
  await handler.post(`${done}/status`, { status: 'done', note: 'Parandatud.' });
  const emails = app.outbox.emails.length;

  app.clock.advance({ hours: 3 });
  await deactivate(hele);

  for (const path of [todo, inProgress, waiting]) {
    expect(await statusOf(operator, path)).toBe('Uus');
    const view = await (await operator.get(path)).text();
    expect(view).not.toContain('Käsitleja: Hele Handler');
    expect(view).toContain(`action="${path}/assign"`);
    expect((await historyOf(operator, path)).at(-1)).toBe('Uus 14. detsember 2026 kell 13:00, Olev Operaator');
  }
  expect(await statusOf(operator, done)).toBe('Tehtud');
  const doneView = await (await operator.get(done)).text();
  expect(doneView).toContain('Käsitleja: Hele Handler');
  expect(plain(doneView)).toContain('Märkus (sisemine) Hele Handler 14. detsember 2026 kell 10:00 Parandatud.');
  expect(await boardCards(operator, 'done')).toEqual(['Tehtud Tea Oluline Veebileht Oodanud 0 päeva Käsitleja: Hele Handler']);
  expect((await board(operator)).flatMap((group) => group.cards)).toHaveLength(1);
  expect(plain(await (await operator.get(inProgress)).text())).toContain('Märkus (sisemine) Hele Handler 14. detsember 2026 kell 10:00 Helistasin pöördujale.');
  expect(app.outbox.emails).toHaveLength(emails);
});

test('the triage list marks requests unassigned by a deactivation and names the account', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Kiire Kati', priority: 'urgent' });

  app.clock.advance({ days: 1 });
  await deactivate(hele);

  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Kiire Kati Veebileht Kiire 1 päev Määramine tühistati, sest konto deaktiveeriti: Hele Handler, 15. detsember 2026 kell 10:00',
    'Mari Maasikas Veebileht Oluline 1 päev Määramine tühistati, sest konto deaktiveeriti: Hele Handler, 15. detsember 2026 kell 10:00',
  ]);
  expect(await triageRows(operator, 'new')).toEqual([]);
  const mark = (await (await operator.get(path)).text()).match(/<p class="request-action request-unassigned">[\s\S]*?<\/p>/)?.[0] ?? '';
  expect(plain(mark)).toBe('Määramine tühistati, sest konto deaktiveeriti: Hele Handler, 15. detsember 2026 kell 10:00');
});

test('a deactivated handler cannot see or change the requests they held', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  await deactivate(hele);

  await handler.get(path);
  expect(handler.location).toBe('/sign-in');
  await handler.post(`${path}/unassign`);
  expect(handler.location).toBe('/sign-in');
});

test('a request unassigned by a deactivation is assigned again as usual, but not to the deactivated account; the mark goes once assigned', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const tiit = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await deactivate(hele);
  expect(await handlerChoice(operator, path, 'Hele Handler')).toBeUndefined();

  const assigned = await assignRequest(operator, path, 'Teine Tiit');

  expect(assigned.status).toBe(200);
  expect(await statusOf(tiit, path)).toBe('Teha');
  expect(await boardCards(tiit, 'todo')).toHaveLength(1);
  expect(await triageRows(operator, 'unassigned')).toEqual([]);
  expect(await (await operator.get(path)).text()).not.toContain('request-unassigned');
  expect(await historyOf(operator, path)).toHaveLength(3);
});

test('a request unassigned by hand and later by a deactivation shows the deactivation, not who unassigned it before', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await handler.post(`${path}/unassign`);
  await assignRequest(operator, path, 'Teine Tiit');

  await deactivate('teine.tiit@example.com');

  expect(await triageRows(operator, 'unassigned')).toEqual([
    'Mari Maasikas Veebileht Oluline 0 päeva Määramine tühistati, sest konto deaktiveeriti: Teine Tiit, 14. detsember 2026 kell 10:00',
  ]);
});

test('deactivating an operator unassigns the requests they held themselves', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await createOperator(app, { email: 'ott@example.com', displayName: 'Ott Operaator' });
  const ott = app.browser();
  await signIn(app, ott, 'ott@example.com');
  const path = await sendAssignedRequest(app, operator, 'Ott Operaator');

  await deactivate('ott@example.com');

  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await triageRows(operator, 'unassigned')).toHaveLength(1);
});

test('a refused deactivation of the last operator leaves their requests with them', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const path = await sendAssignedRequest(app, operator, 'Olev Operaator');
  const accountPage = (await (await operator.get('/staff/accounts')).text()).match(/href="(\/staff\/accounts\/\d+)">Olev Operaator/)![1]!;

  const posted = await operator.post(`${accountPage}/deactivate`);

  expect(posted.status).toBe(422);
  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await boardCards(operator, 'todo')).toHaveLength(1);
  expect(await triageRows(operator, 'unassigned')).toEqual([]);
});

test('deactivating someone does not touch other people’s requests', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const tiit = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  const tiitPath = await sendAssignedRequest(app, operator, 'Teine Tiit', { name: 'Tiidu Töö' });

  await deactivate(hele);

  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await statusOf(tiit, tiitPath)).toBe('Teha');
  expect(await boardCards(tiit, 'todo')).toHaveLength(1);
});
