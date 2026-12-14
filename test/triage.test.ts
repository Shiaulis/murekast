import { expect, test } from 'vitest';
import { startApp, type TestApp } from './support/app.js';
import { sendConfirmedRequest, sendRequest } from './support/requests.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

/** The rows of the New section, as a reader sees them: one line of text each. */
async function newRows(page: Response): Promise<string[]> {
  const html = await page.text();
  const section = html.match(/<section class="triage-section" id="new"[\s\S]*?<\/section>/)?.[0] ?? '';
  return [...section.matchAll(/<tr class="triage-row">([\s\S]*?)<\/tr>/g)].map((row) =>
    row[1]!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

async function triageAfterSigningIn(app: TestApp) {
  const operator = await signedInOperator(app);
  return { operator, page: () => operator.get('/triage') };
}

test('the triage list shows New requests with topic, priority and days waited', async () => {
  const app = startApp();
  const { page } = await triageAfterSigningIn(app);
  await sendConfirmedRequest(app, { name: 'Mari Maasikas', topic: 'website', priority: 'major' });

  const response = await page();

  expect(response.status).toBe(200);
  const html = await response.clone().text();
  expect(await newRows(response)).toEqual(['Mari Maasikas Veebileht Oluline 0 päeva']);
});

test('days waited are whole 24-hour periods since the request was confirmed', async () => {
  const app = startApp();
  const { page } = await triageAfterSigningIn(app);
  const link = await sendRequest(app);
  app.clock.advance({ days: 5 });
  await app.browser().get(link);

  app.clock.advance({ hours: 23, minutes: 59 });
  expect((await newRows(await page()))[0]).toMatch(/ 0 päeva$/);

  app.clock.advance({ minutes: 1 });
  expect((await newRows(await page()))[0]).toMatch(/ 1 päev$/);

  app.clock.advance({ days: 6, hours: 23 });
  expect((await newRows(await page()))[0]).toMatch(/ 7 päeva$/);
});

test('the list is sorted by priority, then by how long each request has waited', async () => {
  const app = startApp();
  const { page } = await triageAfterSigningIn(app);
  await sendConfirmedRequest(app, { name: 'Minor Old', priority: 'minor' });
  app.clock.advance({ hours: 1 });
  await sendConfirmedRequest(app, { name: 'Major Old', priority: 'major' });
  app.clock.advance({ hours: 1 });
  await sendConfirmedRequest(app, { name: 'Urgent Young', priority: 'urgent' });
  app.clock.advance({ hours: 1 });
  await sendConfirmedRequest(app, { name: 'Major Young', priority: 'major' });

  const names = (await newRows(await page())).map((row) => row.split(' ').slice(0, 2).join(' '));

  expect(names).toEqual(['Urgent Young', 'Major Old', 'Major Young', 'Minor Old']);
});

test('an Unconfirmed request is not in the list', async () => {
  const app = startApp();
  const { page } = await triageAfterSigningIn(app);
  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com' });
  await sendConfirmedRequest(app, { name: 'Kinnitatud Kati', email: 'kati@example.com' });

  const response = await page();
  const rows = await newRows(response);

  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain('Kinnitatud Kati');
  expect(rows.join(' ')).not.toContain('Ootav Olga');
});

test('each row opens the request', async () => {
  const app = startApp();
  const { operator, page } = await triageAfterSigningIn(app);
  await sendConfirmedRequest(app, { description: 'Printer ei prindi.' });

  const html = await (await page()).text();
  const link = html.match(/<tr class="triage-row">[\s\S]*?href="([^"]*)"/)?.[1];
  expect(link).toMatch(/^\/requests\/\d+$/);

  const opened = await (await operator.get(link!)).text();
  expect(opened).toContain('Printer ei prindi.');
});

test('an empty list says there is nothing new', async () => {
  const app = startApp();
  const { page } = await triageAfterSigningIn(app);

  const html = await (await page()).text();

  expect(html).toContain('Uusi pöördumisi pole.');
});

test('the list is in the operator’s language', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { language: 'en' });
  await sendConfirmedRequest(app, { topic: 'idea-feedback', priority: 'minor' });
  app.clock.advance({ days: 1 });

  const response = await operator.get('/triage');

  expect(await newRows(response)).toEqual(['Mari Maasikas Idea or feedback Normal 1 day']);
});

test('only operators see the triage list', async () => {
  const app = startApp();
  const handler = await signedInHandler(app);
  await sendConfirmedRequest(app);

  const forHandler = await handler.get('/triage');
  expect(forHandler.status).toBe(403);
  expect(await forHandler.text()).not.toContain('Mari Maasikas');

  const visitor = app.browser();
  await visitor.get('/triage');
  expect(visitor.location).toBe('/sign-in');
});

test('the staff page links an operator to the triage list, and a handler not', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app);

  expect(await (await operator.get('/staff')).text()).toContain('href="/triage"');
  expect(await (await handler.get('/staff')).text()).not.toContain('href="/triage"');
});
