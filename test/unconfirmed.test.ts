import { expect, test } from 'vitest';
import { fromOwnPage, startApp, type Browser, type TestApp } from './support/app.js';
import { sendConfirmedRequest, sendRequest, validRequestForm } from './support/requests.js';
import { createOperator, signedInHandler, signedInOperator, signIn } from './support/staff.js';

const operatorEmail = 'operator.olev@example.com';

/** One section of the triage list, by its id, as HTML. */
async function section(page: Response, id: string): Promise<string> {
  const html = await page.text();
  return html.match(new RegExp(`<section class="triage-section" id="${id}"[\\s\\S]*?</section>`))?.[0] ?? '';
}

/** The rows of a section, as a reader sees them: one line of text each. */
function rows(sectionHtml: string): string[] {
  return [...sectionHtml.matchAll(/<tr class="triage-row">([\s\S]*?)<\/tr>/g)].map((row) =>
    row[1]!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

async function unconfirmedRows(operator: Browser): Promise<string[]> {
  return rows(await section(await operator.get('/triage'), 'unconfirmed'));
}

async function newRows(operator: Browser): Promise<string[]> {
  return rows(await section(await operator.get('/triage'), 'new'));
}

/** The address of the request view of the newest Unconfirmed request, from the triage list's link. */
async function newestUnconfirmedPath(operator: Browser): Promise<string> {
  const html = await section(await operator.get('/triage'), 'unconfirmed');
  const link = html.match(/<tr class="triage-row">[\s\S]*?href="([^"]*)"/)?.[1];
  if (!link) throw new Error('No request in the Unconfirmed section');
  return link;
}

/** The action of the form on a page whose action ends in `ending`. */
function formAction(html: string, ending: string): string {
  const action = [...html.matchAll(/<form[^>]*action="([^"]*)"/g)].map((match) => match[1]!).find((each) => each.endsWith(ending));
  if (!action) throw new Error(`No form posting to …${ending}`);
  return action;
}

/** Sends the form from a browser and returns where it ended up. */
async function sendForm(app: TestApp, fields: Record<string, string> = {}, address?: string) {
  const requester = app.browser({ address });
  const page = await requester.post('/request', { ...validRequestForm, ...fields });
  return { page, location: requester.location };
}

// The hidden field

test('the form has a hidden field that people, screen readers, keyboards and autofill all skip', async () => {
  const app = startApp();

  const html = await (await app.browser().get('/request')).text();
  const trap = html.match(/<div class="request-form-trap"[^>]*>[\s\S]*?<\/div>/)?.[0];

  expect(trap).toBeDefined();
  expect(trap).toContain('aria-hidden="true"');
  expect(trap).toMatch(/<input[^>]*name="reference"/);
  expect(trap).toMatch(/<input[^>]*tabindex="-1"/);
  expect(trap).toMatch(/<input[^>]*autocomplete="off"/);
  const css = await (await app.browser().get('/app.css')).text();
  expect(css).toMatch(/\.request-form-trap\s*\{[^}]*display:\s*none/);
});

test('a form with the hidden field filled in is kept as suspected spam and gets no email', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const before = app.outbox.emails.length;

  const { page, location } = await sendForm(app, { name: 'Robot Rasmus', reference: 'http://spam.example.com' });

  expect(location).toBe('/request/sent?lang=et');
  expect(await page.text()).toContain('Kontrolli oma e-posti');
  expect(app.outbox.emails).toHaveLength(before);
  const listed = await unconfirmedRows(operator);
  expect(listed).toHaveLength(1);
  expect(listed[0]).toContain('Robot Rasmus');
  expect(listed[0]).toContain('Võimalik rämpspost');
});

test('a form with the hidden field left empty is an ordinary Unconfirmed request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  await sendForm(app, { name: 'Ootav Olga', reference: '' });

  expect(app.outbox.to(validRequestForm.email)).toHaveLength(1);
  const listed = await unconfirmedRows(operator);
  expect(listed).toHaveLength(1);
  expect(listed[0]).toContain('Ootav Olga');
  expect(listed[0]).not.toContain('Võimalik rämpspost');
});

// The rate check

test('from one internet address, the sixth form and later within an hour are suspected spam', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const address = '203.0.113.7';

  for (let n = 1; n <= 5; n++) {
    await sendForm(app, { name: `Saatja ${n}`, email: `saatja${n}@example.com` }, address);
    app.clock.advance({ minutes: 1 });
  }
  expect(app.outbox.to('saatja5@example.com')).toHaveLength(1);

  const sixth = await sendForm(app, { name: 'Kuues Kaarel', email: 'kuues@example.com' }, address);
  expect(sixth.location).toBe('/request/sent?lang=et');
  expect(app.outbox.to('kuues@example.com')).toHaveLength(0);

  // Another address is not affected.
  await sendForm(app, { name: 'Teine Tiina', email: 'teine@example.com' }, '198.51.100.20');
  expect(app.outbox.to('teine@example.com')).toHaveLength(1);

  const listed = await unconfirmedRows(operator);
  expect(listed.filter((row) => row.includes('Võimalik rämpspost'))).toHaveLength(1);
  expect(listed.find((row) => row.includes('Kuues Kaarel'))).toContain('Võimalik rämpspost');
});

test('an hour after the earlier forms, the same address is fine again', async () => {
  const app = startApp();
  const address = '203.0.113.7';
  for (let n = 1; n <= 6; n++) {
    await sendForm(app, { email: `saatja${n}@example.com` }, address);
  }
  expect(app.outbox.to('saatja6@example.com')).toHaveLength(0);

  app.clock.advance({ minutes: 59 });
  await sendForm(app, { email: 'veel@example.com' }, address);
  expect(app.outbox.to('veel@example.com')).toHaveLength(0);

  // The first six are now more than an hour old; the one a minute later is not.
  app.clock.advance({ minutes: 1, seconds: 1 });
  await sendForm(app, { email: 'hiljem@example.com' }, address);
  expect(app.outbox.to('hiljem@example.com')).toHaveLength(1);
});

test('without an address from Railway, the rate check does not count the form', async () => {
  const app = startApp();
  for (let n = 1; n <= 7; n++) {
    await sendForm(app, { email: `saatja${n}@example.com` });
  }
  expect(app.outbox.to('saatja7@example.com')).toHaveLength(1);
});

test('the address is read only from X-Real-IP, not from X-Forwarded-For', async () => {
  const app = startApp();
  for (let n = 1; n <= 6; n++) {
    const opened = await app.browser().openedAMinuteAgo();
    await app.app.request('https://murekast.example.com/request', {
      method: 'POST',
      headers: { ...fromOwnPage(app), 'X-Real-IP': `203.0.113.${n}`, 'X-Forwarded-For': '192.0.2.1' },
      body: formData({ ...validRequestForm, email: `saatja${n}@example.com`, opened }),
    });
  }
  expect(app.outbox.to('saatja6@example.com')).toHaveLength(1);
});

function formData(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

// The Unconfirmed section

test('the Unconfirmed section lists unconfirmed requests and nobody is told about them', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const sentToOperator = app.outbox.to(operatorEmail).length;

  await sendRequest(app, { name: 'Ootav Olga', email: 'olga@example.com', topic: 'software' });
  await sendConfirmedRequest(app, { name: 'Kinnitatud Kati', email: 'kati@example.com' });

  const listed = await unconfirmedRows(operator);
  expect(listed).toEqual(['Ootav Olga olga@example.com Tarkvara 14.12.2026 10:00']);
  expect(await newRows(operator)).toHaveLength(1);
  // Only the confirmed one emailed the operator.
  expect(app.outbox.to(operatorEmail)).toHaveLength(sentToOperator + 1);
});

test('an empty Unconfirmed section says so', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  expect(await section(await operator.get('/triage'), 'unconfirmed')).toContain('Kinnitamata pöördumisi pole.');
});

test('unconfirmed requests are kept', async () => {
  const app = startApp();
  await sendRequest(app, { name: 'Ootav Olga' });

  app.clock.advance({ days: 90 });
  const operator = await signedInOperator(app);

  expect((await unconfirmedRows(operator))[0]).toContain('Ootav Olga');
});

test('a handler never sees an Unconfirmed request, by list or by address', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app);
  await sendRequest(app, { name: 'Ootav Olga' });
  const path = await newestUnconfirmedPath(operator);

  expect((await handler.get('/triage')).status).toBe(403);
  const view = await handler.get(path);
  expect(view.status).toBe(404);
  expect(await view.text()).not.toContain('Ootav Olga');
});

// Confirming by hand

test('an operator confirms a request by hand: it becomes New, says who did it, and the operators are emailed', async () => {
  const app = startApp();
  const operator = await signedInOperator(app, { displayName: 'Olev Operaator' });
  await sendRequest(app, { name: 'Helistanud Helle', priority: 'urgent' });
  const path = await newestUnconfirmedPath(operator);
  const sentToOperator = app.outbox.to(operatorEmail).length;

  const view = await (await operator.get(path)).text();
  const confirmed = await operator.post(formAction(view, '/confirm'));

  expect(operator.location).toBe(path);
  const html = await confirmed.text();
  expect(html).toContain('Uus');
  expect(html).toContain('Käsitsi kinnitanud Olev Operaator');
  expect(await unconfirmedRows(operator)).toHaveLength(0);
  expect((await newRows(operator))[0]).toContain('Helistanud Helle');
  const emails = app.outbox.to(operatorEmail);
  expect(emails).toHaveLength(sentToOperator + 1);
  expect(emails.at(-1)!.subject).toBe('Uus pöördumine [Kiire]: Veebileht');
});

test('confirming by hand twice sends the operator email once', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendRequest(app);
  const path = await newestUnconfirmedPath(operator);
  const action = formAction(await (await operator.get(path)).text(), '/confirm');
  const sentToOperator = app.outbox.to(operatorEmail).length;

  await operator.post(action);
  await operator.post(action);

  expect(app.outbox.to(operatorEmail)).toHaveLength(sentToOperator + 1);
});

test('the requester confirming by link after the operator did changes nothing', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const link = await sendRequest(app);
  const path = await newestUnconfirmedPath(operator);
  await operator.post(formAction(await (await operator.get(path)).text(), '/confirm'));
  const sentToOperator = app.outbox.to(operatorEmail).length;

  await app.browser().get(link);

  expect(app.outbox.to(operatorEmail)).toHaveLength(sentToOperator);
  expect(await (await operator.get(path)).text()).toContain('Käsitsi kinnitanud');
});

test('suspected spam can be confirmed by hand too', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendForm(app, { name: 'Päris Piret', reference: 'x' });
  const path = await newestUnconfirmedPath(operator);

  await operator.post(formAction(await (await operator.get(path)).text(), '/confirm'));

  expect((await newRows(operator))[0]).toContain('Päris Piret');
});

test('a request that is already New has no confirm button, and posting one changes nothing', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app);
  const path = new URL(app.outbox.to(operatorEmail).at(-1)!.links[0]!).pathname;
  const sentToOperator = app.outbox.to(operatorEmail).length;

  const html = await (await operator.get(path)).text();
  expect(html).not.toContain(`action="${path}/confirm"`);

  await operator.post(`${path}/confirm`);
  expect(app.outbox.to(operatorEmail)).toHaveLength(sentToOperator);
  expect(await (await operator.get(path)).text()).not.toContain('Käsitsi kinnitanud');
});

test('a handler cannot confirm or delete a request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app);
  await sendRequest(app, { name: 'Ootav Olga' });
  const path = await newestUnconfirmedPath(operator);

  expect((await handler.post(`${path}/confirm`)).status).toBe(403);
  expect((await handler.post(`${path}/delete`)).status).toBe(403);
  expect((await handler.get(`${path}/delete`)).status).toBe(403);

  expect((await unconfirmedRows(operator))[0]).toContain('Ootav Olga');
});

test('someone not signed in cannot confirm or delete a request', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendRequest(app, { name: 'Ootav Olga' });
  const path = await newestUnconfirmedPath(operator);
  const visitor = app.browser();

  await visitor.post(`${path}/confirm`);
  expect(visitor.location).toBe('/sign-in');
  await visitor.post(`${path}/delete`);
  expect(visitor.location).toBe('/sign-in');

  expect((await unconfirmedRows(operator))[0]).toContain('Ootav Olga');
});

// Deleting

test('an operator deletes a request after confirming on a second page, and it is gone everywhere', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const link = await sendRequest(app, { name: 'Robot Rasmus' });
  const path = await newestUnconfirmedPath(operator);

  const view = await (await operator.get(path)).text();
  const askLink = view.match(new RegExp(`href="(${path}/delete)"`))?.[1];
  expect(askLink).toBeDefined();
  const ask = await (await operator.get(askLink!)).text();
  expect(ask).toContain('Robot Rasmus');
  expect(ask).toContain('Seda ei saa tagasi võtta.');

  await operator.post(formAction(ask, '/delete'));

  expect(operator.location).toBe('/triage');
  expect(await unconfirmedRows(operator)).toHaveLength(0);
  expect((await operator.get(path)).status).toBe(404);

  const unknown = await app.browser().get(`/r/${'x'.repeat(43)}`);
  const deleted = await app.browser().get(link);
  expect(deleted.status).toBe(404);
  // The same page, apart from the language link, which keeps the address.
  const main = async (page: Response) => (await page.text()).match(/<main[\s\S]*<\/main>/)?.[0];
  const unknownMain = await main(unknown);
  expect(unknownMain).toBeDefined();
  expect(await main(deleted)).toBe(unknownMain);
});

test('opening the delete page alone deletes nothing', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendRequest(app, { name: 'Ootav Olga' });
  const path = await newestUnconfirmedPath(operator);

  await operator.get(`${path}/delete`);

  expect((await unconfirmedRows(operator))[0]).toContain('Ootav Olga');
});

test('a New request can be deleted too', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app, { name: 'Kinnitatud Kati' });
  const path = new URL(app.outbox.to(operatorEmail).at(-1)!.links[0]!).pathname;

  const ask = await (await operator.get(`${path}/delete`)).text();
  await operator.post(formAction(ask, '/delete'));

  expect(await newRows(operator)).toHaveLength(0);
  expect((await operator.get(path)).status).toBe(404);
});

test('deleting a request that is not there shows the not-found page', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  expect((await operator.get('/requests/999/delete')).status).toBe(404);
  expect((await operator.post('/requests/999/delete')).status).toBe(404);
  expect((await operator.post('/requests/999/confirm')).status).toBe(404);
});

test('the Unconfirmed section and the buttons are in the operator’s language', async () => {
  const app = startApp();
  await createOperator(app, { email: 'olev@example.com', displayName: 'Olev', language: 'en' });
  const operator = app.browser();
  await signIn(app, operator, 'olev@example.com');
  await sendForm(app, { reference: 'x' });
  const path = await newestUnconfirmedPath(operator);

  expect((await unconfirmedRows(operator))[0]).toContain('Suspected spam');
  const view = await (await operator.get(path)).text();
  expect(view).toContain('Confirm by hand');
  expect(view).toContain('Delete');
});
