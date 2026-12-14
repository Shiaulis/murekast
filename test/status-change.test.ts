import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { boardCards } from './support/board.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { deactivate, signedInHandler, signedInOperator } from './support/staff.js';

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
  return [...html.matchAll(/<li class="status-history-entry">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(),
  );
}

async function setUp(app: TestApp, fields: Parameters<typeof sendAssignedRequest>[3] = {}) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', fields);
  return { operator, handler, path };
}

// Who may not

test('a handler cannot change the status of someone else’s request, even by posting the form directly', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  const emails = app.outbox.emails.length;

  for (const [status, note] of [['in_progress', 'Teen ise.'], ['done', 'Teen ise.'], ['done', '']] as const) {
    const posted = await other.post(`${path}/status`, { status, note });
    expect(posted.status).toBe(404);
    expect(await posted.text()).toContain('Pöördumist ei leitud');
  }

  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await (await operator.get(path)).text()).not.toContain('Teen ise.');
  expect(app.outbox.emails).toHaveLength(emails);
});

test('someone not signed in cannot change a status', async () => {
  const app = startApp();
  const { operator, path } = await setUp(app);

  const posted = await app.browser().post(`${path}/status`, { status: 'done', note: 'Tehtud.' });

  expect(await posted.text()).toContain('action="/sign-in"');
  expect(await statusOf(operator, path)).toBe('Teha');
});

test('the picker is not for a New or an Unconfirmed request, even for an operator posting directly', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { name: 'Uus Uku' });
  const newPath = newestRequestPath(app);
  const firstId = Number(newPath.split('/').at(-1));
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  const unconfirmedPath = `/requests/${firstId + 1}`;
  const emails = app.outbox.emails.length;

  expect(await (await operator.get(newPath)).text()).not.toContain(`action="${newPath}/status"`);
  expect(await (await operator.get(unconfirmedPath)).text()).not.toContain(`action="${unconfirmedPath}/status"`);

  for (const [path, before] of [
    [newPath, 'Uus'],
    [unconfirmedPath, 'Kinnitamata'],
  ] as const) {
    for (const status of ['todo', 'in_progress', 'done']) {
      const posted = await operator.post(`${path}/status`, { status, note: 'Proov.' });
      expect(posted.status).toBe(409);
      expect(await posted.text()).toContain('Pöördumine pole veel kellelegi määratud');
    }
    expect(await statusOf(operator, path)).toBe(before);
  }
  expect(app.outbox.emails).toHaveLength(emails);
});

test('the picker cannot move a request back to New or Unconfirmed, or to a status that does not exist', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  for (const status of ['new', 'unconfirmed', 'closed', '']) {
    const posted = await handler.post(`${path}/status`, { status, note: 'Proov.' });
    expect(posted.status).toBe(422);
    expect(await posted.text()).toContain('Vali olek nimekirjast.');
  }

  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await historyOf(operator, path)).toHaveLength(1);
});

test('moving to Done without a note is refused, keeps what was picked and typed, and changes nothing', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const emails = app.outbox.emails.length;

  for (const note of ['', '   \n  ']) {
    const posted = await handler.post(`${path}/status`, { status: 'done', note });
    const html = await posted.text();

    expect(posted.status).toBe(422);
    expect(html).toContain('Olekuks „Tehtud“ on vaja märkust');
    expect(html).toMatch(/<option value="done" selected="">Tehtud<\/option>/);
    expect(html).toContain(`action="${path}/status"`);
  }
  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await historyOf(operator, path)).toHaveLength(1);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('a note that is too long is refused with the status, and what was typed is kept', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const long = 'Pikk märkus. '.repeat(400);

  const posted = await handler.post(`${path}/status`, { status: 'done', note: long });
  const html = await posted.text();

  expect(posted.status).toBe(422);
  expect(html).toContain('Märkus on liiga pikk: kuni 5000 märki.');
  expect(html).toContain(long.trim());
  expect(await statusOf(operator, path)).toBe('Teha');
  expect(await (await operator.get(path)).text()).not.toContain('Pikk märkus.');
  expect(app.outbox.to(mari).filter((email) => /tehtud/.test(email.subject))).toEqual([]);
});

// Who may

test('the handler moves their request through In progress, Waiting and Done with the picker', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const view = await (await handler.get(path)).text();

  expect(view).toContain(`<form method="post" action="${path}/status"`);
  expect(view).toMatch(/<option value="todo" selected="">Teha<\/option>/);
  expect(view).not.toContain('draggable');

  await handler.post(`${path}/status`, { status: 'in_progress', note: '' });
  expect(await statusOf(handler, path)).toBe('Töös');
  await handler.post(`${path}/status`, { status: 'waiting', note: 'Ootan pöördujalt ekraanipilti.' });
  expect(await statusOf(handler, path)).toBe('Ootel');
  const done = await handler.post(`${path}/status`, { status: 'done', note: 'Ei tee: kalender asendub uuega.' });

  expect(done.status).toBe(200);
  expect(handler.location).toBe(path);
  expect(await statusOf(operator, path)).toBe('Tehtud');
  const html = await (await operator.get(path)).text();
  expect(html).toContain('Ootan pöördujalt ekraanipilti.');
  expect(html).toContain('Ei tee: kalender asendub uuega.');
});

test('an operator can change the status of any assigned request', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  expect(await (await operator.get(path)).text()).toContain(`action="${path}/status"`);
  await operator.post(`${path}/status`, { status: 'waiting', note: '' });

  expect(await statusOf(handler, path)).toBe('Ootel');
  expect(await boardCards(handler, 'waiting')).toHaveLength(1);
});

test('each status change is timestamped, with who made it', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);

  app.clock.advance({ hours: 1, minutes: 5 });
  await handler.post(`${path}/status`, { status: 'in_progress', note: '' });
  app.clock.advance({ days: 1 });
  await operator.post(`${path}/status`, { status: 'done', note: 'Parandatud.' });

  expect(await historyOf(handler, path)).toEqual([
    'Teha 14. detsember 2026 kell 10:00, Olev Operaator',
    'Töös 14. detsember 2026 kell 11:05, Hele Handler',
    'Tehtud 15. detsember 2026 kell 11:05, Olev Operaator',
  ]);
});

test('picking the status the request already has changes nothing, but keeps a note typed with it', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Valmis.' });
  const emails = app.outbox.emails.length;

  await handler.post(`${path}/status`, { status: 'done', note: '' });
  await handler.post(`${path}/status`, { status: 'done', note: 'Lisaks: pöörduja tänas.' });

  expect(await statusOf(operator, path)).toBe('Tehtud');
  expect(await historyOf(operator, path)).toHaveLength(2);
  expect(await (await operator.get(path)).text()).toContain('Lisaks: pöörduja tänas.');
  expect(app.outbox.emails).toHaveLength(emails);
});

test('Done can be left again by the handler, without a note, and that sends the requester nothing', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Valmis.' });
  const toMari = app.outbox.to(mari).length;

  const reopened = await handler.post(`${path}/status`, { status: 'in_progress', note: '' });

  expect(reopened.status).toBe(200);
  expect(await statusOf(operator, path)).toBe('Töös');
  expect(app.outbox.to(mari)).toHaveLength(toMari);
});

// The Done email

test('marking Done emails the requester in the request’s language, with the priority and the button to the request page', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app, { priority: 'urgent', topic: 'software' });
  const confirmLink = app.outbox.to(mari)[0]!.links[0]!;

  await handler.post(`${path}/status`, { status: 'done', note: 'Sisemine: parool oli aegunud, uuendasin.' });
  const email = app.outbox.last();

  expect(email.to).toBe(mari);
  expect(email.language).toBe('et');
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.subject).toBe('Sinu pöördumine on tehtud [Kiire]');
  expect(email.text).toContain('Tere, Mari Maasikas!');
  expect(email.text).toContain('Tarkvara');
  expect(email.text).toContain('Ava oma pöördumine');
  expect(email.text).toContain('kasuta nuppu: ära vasta sellele kirjale');
  expect(email.links).toEqual([confirmLink]);
  expect(email.html).not.toContain('parool oli aegunud');
});

test('the Done email is in English for a request sent in English, whatever the handler’s language', async () => {
  const app = startApp();
  const { operator, handler } = await setUp(app);
  // That request was sent in Estonian; send one in English.
  await app.browser().post('/request?lang=en', {
    name: 'Mary Smith',
    email: 'mary@example.com',
    topic: 'website',
    priority: 'major',
    description: 'The calendar does not open.',
  });
  await app.browser().get(app.outbox.to('mary@example.com')[0]!.links[0]!);
  const english = newestRequestPath(app);
  const choice = (await (await operator.get(english)).text()).match(/<option value="(\d+)"[^>]*>Hele Handler/)![1]!;
  await operator.post(`${english}/assign`, { handler: choice });

  await handler.post(`${english}/status`, { status: 'done', note: 'Fixed.' });
  const email = app.outbox.last();

  expect(email.to).toBe('mary@example.com');
  expect(email.language).toBe('en');
  expect(email.subject).toBe('Your request is done [Major]');
  expect(email.text).toContain('Open your request');
  expect(email.text).toContain('To write to us, use the button rather than Reply.');
  expect(email.links).toEqual([app.outbox.to('mary@example.com')[0]!.links[0]!]);
});

test('no other status change emails the requester', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  const toMari = app.outbox.to(mari).length;

  await handler.post(`${path}/status`, { status: 'in_progress', note: '' });
  await handler.post(`${path}/status`, { status: 'waiting', note: 'Ootan.' });
  await operator.post(`${path}/status`, { status: 'todo', note: '' });
  await handler.post(`${path}/notes`, { note: 'Märkus.' });

  expect(app.outbox.to(mari)).toHaveLength(toMari);
});

test('each time a request enters Done the requester gets the Done email again', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);
  const done = () => app.outbox.to(mari).filter((email) => email.subject.startsWith('Sinu pöördumine on tehtud'));

  await handler.post(`${path}/status`, { status: 'done', note: 'Valmis.' });
  expect(done()).toHaveLength(1);
  await handler.post(`${path}/status`, { status: 'waiting', note: '' });
  await handler.post(`${path}/status`, { status: 'done', note: 'Nüüd päriselt valmis.' });

  expect(done()).toHaveLength(2);
});

test('the request page shows the new status but never the Done note', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);

  await handler.post(`${path}/status`, { status: 'done', note: 'Sisemine põhjus: dubleeritud.' });
  const page = await (await app.browser().get(app.outbox.to(mari)[0]!.links[0]!)).text();

  expect(page).toContain('Tehtud');
  expect(page).not.toContain('Sisemine põhjus');
});

test('the picker and the Done email are in each person’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: 'en' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');

  const view = await (await handler.get(path)).text();
  expect(view).toContain('Change status');
  expect(view).toMatch(/<option value="in_progress">In progress<\/option>/);
  const refused = await (await handler.post(`${path}/status`, { status: 'done', note: '' })).text();
  expect(refused).toContain('Done needs a note');

  await handler.post(`${path}/status`, { status: 'done', note: 'Fixed.' });
  expect(app.outbox.last().subject).toBe('Sinu pöördumine on tehtud [Oluline]');
});

test('an operator moving a deactivated handler’s Done request out of Done returns it to the triage list instead', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Parandatud.' });
  await deactivate(hele);
  expect(await statusOf(operator, path)).toBe('Tehtud');
  const emails = app.outbox.emails.length;
  app.clock.advance({ days: 1 });

  // Picking Done again leaves it Done, with its handler.
  await operator.post(`${path}/status`, { status: 'done', note: '' });
  expect(await statusOf(operator, path)).toBe('Tehtud');

  const moved = await operator.post(`${path}/status`, { status: 'in_progress', note: 'Liige helistas: ikka katki.' });

  // Not In progress under an account that is gone: New, unassigned, marked as unassigned from it.
  expect(moved.status).toBe(200);
  expect(await statusOf(operator, path)).toBe('Uus');
  expect((await historyOf(operator, path)).at(-1)).toBe('Uus 15. detsember 2026 kell 10:00, Olev Operaator');
  const view = await (await operator.get(path)).text();
  expect(view).toContain('Liige helistas: ikka katki.');
  expect(view.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).toContain('Määramine tühistati, sest konto deaktiveeriti: Hele Handler');
  expect(view).toContain(`action="${path}/assign"`);
  expect(await (await operator.get('/triage')).text()).toContain('id="unassigned"');
  expect(await boardCards(operator, 'in_progress')).toEqual([]);
  expect(app.outbox.emails).toHaveLength(emails);
});

test('reopening a Done request whose handler is deactivated tells the operator it is back on the triage list', async () => {
  const app = startApp();
  const { operator, handler, path } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'done', note: 'Parandatud.' });
  await deactivate(hele);

  const moved = await operator.post(`${path}/status`, { status: 'todo', note: '' });

  const page = await moved.text();
  expect(page).toContain('Selle pöördumise käsitleja pole enam aktiivne, nii et see on tagasi triaažinimekirjas.');
  expect(await statusOf(operator, path)).toBe('Uus');
  expect(await (await operator.get(path)).text()).not.toContain('käsitleja pole enam aktiivne');
  expect(await (await operator.get('/triage')).text()).toContain(`href="${path}"`);
});

test('an ordinary status change shows no such notice', async () => {
  const app = startApp();
  const { handler, path } = await setUp(app);

  const moved = await handler.post(`${path}/status`, { status: 'in_progress', note: '' });

  expect(await moved.text()).not.toContain('käsitleja pole enam aktiivne');
});
