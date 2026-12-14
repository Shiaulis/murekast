import { expect, test } from 'vitest';
import { startApp } from './support/app.js';
import { sendAssignedRequest } from './support/assign.js';
import { board, boardCards } from './support/board.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { createOperator, signedInHandler, signedInOperator, signIn } from './support/staff.js';

const hele = 'handler.hele@example.com';

test('a handler’s board shows only the requests assigned to them', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const other = await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Mari Maasikas' });
  await sendAssignedRequest(app, operator, 'Teine Tiit', { name: 'Kati Kask' });
  await sendConfirmedRequest(app, { name: 'Uus Uku' });
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });

  const page = await handler.get('/board');
  const html = await page.text();

  expect(page.status).toBe(200);
  expect(html).toContain('Mari Maasikas');
  expect(html).not.toMatch(/Kati Kask|Uus Uku|Ootav Olga|Teine Tiit/);
  expect(await boardCards(handler, 'todo')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva']);
  expect(await boardCards(other, 'todo')).toEqual(['Kati Kask Oluline Veebileht Oodanud 0 päeva']);
});

test('an operator’s board shows every assigned request with its handler, and no Unconfirmed or New ones', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Mari Maasikas' });
  await sendAssignedRequest(app, operator, 'Teine Tiit', { name: 'Kati Kask' });
  await sendConfirmedRequest(app, { name: 'Uus Uku' });
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });

  expect(await boardCards(operator, 'todo')).toEqual([
    'Mari Maasikas Oluline Veebileht Oodanud 0 päeva Käsitleja: Hele Handler',
    'Kati Kask Oluline Veebileht Oodanud 0 päeva Käsitleja: Teine Tiit',
  ]);
  expect(await (await operator.get('/board')).text()).not.toMatch(/Uus Uku|Ootav Olga/);
});

test('the board has a group for each status, in order, even when empty', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });

  const empty = await board(handler);
  expect(empty.map((group) => group.status)).toEqual(['todo', 'in_progress', 'waiting', 'done']);
  expect(empty.map((group) => group.heading)).toEqual(['Teha 0', 'Töös 0', 'Ootel 0', 'Tehtud 0']);
  expect(empty.flatMap((group) => group.cards)).toEqual([]);
  expect(await (await handler.get('/board')).text()).toContain('Siin pole pöördumisi.');

  await sendAssignedRequest(app, operator, 'Hele Handler');
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Kati Kask' });

  expect((await board(handler)).map((group) => group.heading)).toEqual(['Teha 2', 'Töös 0', 'Ootel 0', 'Tehtud 0']);
});

test('a group is sorted by priority, then by how long each request has waited', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  // Assigned in a different order from the one they were confirmed in: the order assigned plays no part.
  await sendConfirmedRequest(app, { name: 'Minor Old', priority: 'minor' });
  app.clock.advance({ hours: 1 });
  await sendConfirmedRequest(app, { name: 'Major Old', priority: 'major' });
  app.clock.advance({ hours: 1 });
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Urgent Young', priority: 'urgent' });
  app.clock.advance({ hours: 1 });
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Major Young', priority: 'major' });
  const waiting = (await (await operator.get('/triage')).text()).match(/href="(\/requests\/\d+)">(Minor Old|Major Old)</g)!;
  for (const link of waiting.reverse()) {
    const path = link.match(/\/requests\/\d+/)![0];
    const choice = (await (await operator.get(path)).text()).match(/<option value="(\d+)"[^>]*>Hele Handler/)![1]!;
    await operator.post(`${path}/assign`, { handler: choice });
  }

  const names = (await boardCards(handler, 'todo')).map((card) => card.split(' ').slice(0, 2).join(' '));

  expect(names).toEqual(['Urgent Young', 'Major Old', 'Major Young', 'Minor Old']);
});

test('each request shows how many days it has waited since it was confirmed, not since it was assigned', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const link = await sendRequest(app);
  app.clock.advance({ days: 4 });
  await app.browser().get(link);
  app.clock.advance({ days: 2 });
  await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Kati Kask', email: 'kati@example.com' });
  const first = (await (await operator.get('/triage')).text()).match(/href="(\/requests\/\d+)">Mari Maasikas</)![1]!;
  const choice = (await (await operator.get(first)).text()).match(/<option value="(\d+)"[^>]*>Hele Handler/)![1]!;
  await operator.post(`${first}/assign`, { handler: choice });

  expect(await boardCards(handler, 'todo')).toEqual([
    'Mari Maasikas Oluline Veebileht Oodanud 2 päeva',
    'Kati Kask Oluline Veebileht Oodanud 0 päeva',
  ]);

  app.clock.advance({ hours: 23, minutes: 59 });
  expect((await boardCards(handler, 'todo'))[1]).toMatch(/Oodanud 0 päeva$/);
  app.clock.advance({ minutes: 1 });
  expect(await boardCards(handler, 'todo')).toEqual([
    'Mari Maasikas Oluline Veebileht Oodanud 3 päeva',
    'Kati Kask Oluline Veebileht Oodanud 1 päev',
  ]);
});

test('each card opens the request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler', { description: 'Printer ei prindi.' });

  const [todo] = await board(handler);

  expect(todo!.links).toEqual([path]);
  expect(await (await handler.get(todo!.links[0]!)).text()).toContain('Printer ei prindi.');
});

test('the board is in the account’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: 'en' });
  await sendAssignedRequest(app, operator, 'Hele Handler', { topic: 'idea-feedback', priority: 'urgent' });
  app.clock.advance({ days: 1 });

  const html = await (await handler.get('/board')).text();

  expect(html).toContain('<html lang="en">');
  expect((await board(handler)).map((group) => group.heading)).toEqual(['To do 1', 'In progress 0', 'Waiting 0', 'Done 0']);
  expect(await boardCards(handler, 'todo')).toEqual(['Mari Maasikas Urgent Idea or feedback Waited 1 day']);
});

test('an operator sees on the board the requests of another operator too', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const second = await createOperator(app, { email: 'oskar@example.com', displayName: 'Oskar Operaator' });
  const oskar = app.browser();
  await signIn(app, oskar, second.email);
  await sendAssignedRequest(app, operator, 'Oskar Operaator');

  expect(await boardCards(operator, 'todo')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva Käsitleja: Oskar Operaator']);
  expect(await boardCards(oskar, 'todo')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva Käsitleja: Oskar Operaator']);
});

test('text that looks like HTML is shown as text on the board', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await signedInHandler(app, { email: hele, displayName: '<b>Hele</b>' });
  await sendAssignedRequest(app, operator, '&lt;b&gt;Hele&lt;/b&gt;', { name: '<script>alert(1)</script>' });

  const html = await (await operator.get('/board')).text();

  expect(html).not.toContain('<script>alert(1)</script>');
  expect(html).not.toContain('<b>Hele</b>');
  expect(html).toContain('&lt;script&gt;');
});

test('the board is columns on a wide screen and one list on a phone, with plain CSS', async () => {
  const app = startApp();
  const handler = await signedInHandler(app);

  const html = await (await handler.get('/board')).text();
  const css = await (await handler.get('/app.css')).text();

  expect(html).toContain('<div class="board">');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('draggable');
  // One column by default (a phone), four from a wide screen on.
  expect(css).toMatch(/\.board\s*\{[^}]*grid-template-columns:\s*1fr/);
  expect(css).toMatch(/@media \(min-width: 60rem\)\s*\{\s*\.board\s*\{[^}]*grid-template-columns:\s*repeat\(4/);
});

test('the staff page links operators and handlers to the board', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app);

  expect(await (await operator.get('/staff')).text()).toContain('href="/board"');
  expect(await (await handler.get('/staff')).text()).toContain('href="/board"');
});

test('the other groups fill as the status of each request changes', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const first = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Mari Maasikas' });
  const second = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Kati Kask', email: 'kati@example.com' });
  const third = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Uku Uus', email: 'uku@example.com' });

  await handler.post(`${first}/status`, { status: 'in_progress', note: '' });
  await handler.post(`${second}/status`, { status: 'waiting', note: '' });
  await handler.post(`${third}/status`, { status: 'done', note: 'Valmis.' });

  expect(await boardCards(handler, 'todo')).toEqual([]);
  expect(await boardCards(handler, 'in_progress')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva']);
  expect(await boardCards(handler, 'waiting')).toEqual(['Kati Kask Oluline Veebileht Oodanud 0 päeva']);
  expect(await boardCards(handler, 'done')).toEqual(['Uku Uus Oluline Veebileht Oodanud 0 päeva']);
});

test('an operator sees requests in every group, with their handlers', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  await signedInHandler(app, { email: 'teine.tiit@example.com', displayName: 'Teine Tiit' });
  const first = await sendAssignedRequest(app, operator, 'Hele Handler', { name: 'Mari Maasikas' });
  const second = await sendAssignedRequest(app, operator, 'Teine Tiit', { name: 'Kati Kask', email: 'kati@example.com' });

  await operator.post(`${first}/status`, { status: 'done', note: 'Valmis.' });
  await operator.post(`${second}/status`, { status: 'in_progress', note: '' });

  expect((await board(operator)).map((group) => group.heading)).toEqual(['Teha 0', 'Töös 1', 'Ootel 0', 'Tehtud 1']);
  expect(await boardCards(operator, 'done')).toEqual(['Mari Maasikas Oluline Veebileht Oodanud 0 päeva Käsitleja: Hele Handler']);
  expect(await boardCards(operator, 'in_progress')).toEqual(['Kati Kask Oluline Veebileht Oodanud 0 päeva Käsitleja: Teine Tiit']);
});
