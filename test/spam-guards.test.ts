import { expect, test } from 'vitest';
import { openedFieldOf, startApp, type Browser, type TestApp } from './support/app.js';
import { sendRequest, validRequestForm } from './support/requests.js';
import { signedInOperator } from './support/staff.js';

// The stronger spam guards: sent too fast, one pending confirmation per
// address, and a daily cap on confirmation emails. None of them loses a
// request: a caught one waits in Unconfirmed, marked, with no email.

const operatorEmail = 'operator.olev@example.com';

/** The rows of the Unconfirmed section, one line of text each. */
async function unconfirmedRows(operator: Browser): Promise<string[]> {
  const html = await (await operator.get('/triage')).text();
  const section = html.match(/<section class="triage-section" id="unconfirmed"[\s\S]*?<\/section>/)?.[0] ?? '';
  return [...section.matchAll(/<tr class="triage-row">([\s\S]*?)<\/tr>/g)].map((row) =>
    row[1]!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

/** The request view of the Unconfirmed request sent by `name`, as text. */
async function requestViewOf(operator: Browser, name: string): Promise<string> {
  const html = await (await operator.get('/triage')).text();
  const link = new RegExp(`href="([^"]*)">${name}</a>`).exec(html)?.[1];
  if (!link) throw new Error(`No request from ${name} on the triage list`);
  return (await (await operator.get(link)).text()).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
}

/** Opens the form as a person does, and returns the page's `opened` field. */
async function openForm(requester: Browser): Promise<string> {
  return openedFieldOf(await (await requester.get('/request')).text());
}

/** The emails that warned the operator about the daily cap. */
function capWarnings(app: TestApp) {
  return app.outbox.to(operatorEmail).filter((email) => email.subject.includes('kinnituskirjad on otsas'));
}

test('an ordinary request goes through with all three guards on', async () => {
  const app = startApp({ settings: { confirmationEmailsPerDay: 50 } });
  const operator = await signedInOperator(app);
  const requester = app.browser({ address: '203.0.113.7' });

  const opened = await openForm(requester);
  app.clock.advance({ seconds: 40 });
  const page = await requester.post('/request', { ...validRequestForm, opened });

  expect(requester.location).toBe('/request/sent?lang=et');
  expect(await page.text()).toContain('Kontrolli oma e-posti');
  const sent = app.outbox.to(validRequestForm.email);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.subject).toContain('Kinnita oma pöördumine');
  expect(await unconfirmedRows(operator)).toEqual(['Mari Maasikas mari@example.com Veebileht 14.12.2026 10:00']);

  await app.browser().get(sent[0]!.links[0]!);
  expect(await unconfirmedRows(operator)).toEqual([]);
});

// Sent too fast

test('a form sent within 3 seconds of opening is suspected spam, kept, and gets no email', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const requester = app.browser();

  const opened = await openForm(requester);
  app.clock.advance({ seconds: 2 });
  const page = await requester.post('/request', { ...validRequestForm, opened });

  // The bot sees the usual page.
  expect(requester.location).toBe('/request/sent?lang=et');
  expect(await page.text()).toContain('Kontrolli oma e-posti');
  expect(app.outbox.to(validRequestForm.email)).toEqual([]);
  const [row] = await unconfirmedRows(operator);
  expect(row).toContain('Mari Maasikas');
  expect(row).toContain('Võimalik rämpspost: saadetud liiga kiiresti');
  expect(await requestViewOf(operator, 'Mari Maasikas')).toContain('vähem kui 3 sekundit pärast avamist');
});

test('a form sent 3 seconds after opening goes through', async () => {
  const app = startApp();
  const requester = app.browser();

  const opened = await openForm(requester);
  app.clock.advance({ seconds: 3 });
  await requester.post('/request', { ...validRequestForm, opened });

  expect(app.outbox.to(validRequestForm.email)).toHaveLength(1);
});

test('a form without the opened time, or with one the app did not sign, counts as too fast', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);
  const real = await app.browser().openedAMinuteAgo();
  const [time, signature] = real.split('.');
  const earlier = `${Number(time) - 60_000}.${signature}`;

  await app.browser().post('/request', { ...validRequestForm, name: 'Puuduv Peeter', email: 'peeter@example.com', opened: '' });
  await app.browser().post('/request', { ...validRequestForm, name: 'Muudetud Malle', email: 'malle@example.com', opened: earlier });
  await app.browser().post('/request', { ...validRequestForm, name: 'Vale Vello', email: 'vello@example.com', opened: `${time}.abc` });

  expect(app.outbox.emails.filter((email) => email.to !== operatorEmail)).toEqual([]);
  const rows = await unconfirmedRows(operator);
  expect(rows).toHaveLength(3);
  for (const row of rows) expect(row).toContain('Võimalik rämpspost: saadetud liiga kiiresti');
});

test('a form shown again to fix a mistake keeps the time it was first opened', async () => {
  const app = startApp();
  const requester = app.browser();

  const opened = await openForm(requester);
  app.clock.advance({ seconds: 20 });
  const again = await (await requester.post('/request', { ...validRequestForm, name: '', opened })).text();
  expect(again).toContain('Kirjuta oma nimi.');
  expect(openedFieldOf(again)).toBe(opened);

  // Fixed and sent again at once: it was opened long enough ago.
  app.clock.advance({ seconds: 1 });
  await requester.post('/request', { ...validRequestForm, opened: openedFieldOf(again) });
  expect(app.outbox.to(validRequestForm.email)).toHaveLength(1);
});

test('the form opened before a restart still counts: the key is kept in the database', async () => {
  const first = startApp();
  const opened = await openForm(first.browser());
  const restarted = startApp();
  restarted.clock.advance({ minutes: 1 });

  await restarted.browser().post('/request', { ...validRequestForm, opened });

  expect(restarted.outbox.to(validRequestForm.email)).toHaveLength(1);
});

// One pending confirmation per address

test('while a request waits for confirmation, another from the same address gets no second email', async () => {
  const app = startApp();
  const operator = await signedInOperator(app);

  await sendRequest(app, { name: 'Mari Maasikas', description: 'Esimene' });
  const firstPage = await (await app.browser().get('/request/sent')).text();
  const requester = app.browser();
  const page = await requester.post('/request', { ...validRequestForm, email: 'MARI@example.com', description: 'Teine' });

  // The same page as for anyone, which says what to do without revealing the address is known.
  expect(requester.location).toBe('/request/sent?lang=et');
  const html = await page.text();
  expect(html).toBe(firstPage);
  expect(html).toContain('Kui mõni sinu varasem pöördumine ootab veel kinnitust, uut kirja ei tule');
  expect(app.outbox.to(validRequestForm.email)).toHaveLength(1);
  expect(app.outbox.to('MARI@example.com')).toEqual([]);

  const rows = await unconfirmedRows(operator);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toContain('Kirjata: varasem pöördumine kinnitamata');
  expect(rows[1]).not.toContain('Kirjata');
});

test('once the earlier request is confirmed, the address gets a confirmation email again', async () => {
  const app = startApp();
  const link = await sendRequest(app);
  await app.browser().get(link);

  await sendRequest(app, { description: 'Uus mure' });

  expect(app.outbox.to(validRequestForm.email)).toHaveLength(2);
});

test('an earlier request that got no email does not hold back the next one', async () => {
  const app = startApp();
  await app.browser().post('/request', { ...validRequestForm, reference: 'robot' });
  expect(app.outbox.to(validRequestForm.email)).toEqual([]);

  await sendRequest(app);

  expect(app.outbox.to(validRequestForm.email)).toHaveLength(1);
});

test('the request page says in English too that no new email comes for an earlier unconfirmed request', async () => {
  const app = startApp();
  const html = await (await app.browser().get('/request/sent?lang=en')).text();

  expect(html).toContain('If an earlier request of yours is still waiting to be confirmed, no new email comes');
  expect(html).toContain('Check your email');
});

// The daily cap

test('after the daily cap, requests send no email, the requester is told, and the operator is warned once', async () => {
  const app = startApp({ settings: { confirmationEmailsPerDay: 2 } });
  const operator = await signedInOperator(app, { language: 'en' });
  const second = await signedInOperator(app, { email: 'operator.olga@example.com', displayName: 'Olga Operaator' });

  await sendRequest(app, { name: 'Esimene Eeva', email: 'eeva@example.com' });
  await sendRequest(app, { name: 'Teine Tiina', email: 'tiina@example.com' });
  const requester = app.browser();
  const page = await requester.post('/request', { ...validRequestForm, name: 'Kolmas Kati', email: 'kati@example.com' });

  expect(requester.location).toBe('/request/saved?lang=et');
  const html = await page.text();
  expect(html).toContain('Pöördumine on salvestatud');
  expect(html).toContain('seekord e-kirja ei tule');
  expect(html).not.toContain('Kontrolli oma e-posti');
  expect(app.outbox.to('kati@example.com')).toEqual([]);

  await app.browser().post('/request', { ...validRequestForm, name: 'Neljas Nele', email: 'nele@example.com' });
  expect(app.outbox.to('nele@example.com')).toEqual([]);

  // One warning to each operator, in their own language, however many were held.
  const warnings = app.outbox.emails.filter((email) => /confirmation emails are used up|kinnituskirjad on otsas/.test(email.subject));
  expect(warnings.map((email) => email.to).sort()).toEqual([operatorEmail, 'operator.olga@example.com']);
  const english = warnings.find((email) => email.to === operatorEmail)!;
  expect(english.subject).toBe('Today’s confirmation emails are used up');
  expect(english.text).toContain('2 confirmation emails today');
  expect(english.links[0]).toBe('https://murekast.example.com/triage#unconfirmed');
  expect(warnings.find((email) => email.to === 'operator.olga@example.com')!.language).toBe('et');

  const rows = await unconfirmedRows(operator);
  expect(rows.filter((row) => row.includes('No email: daily limit reached'))).toHaveLength(2);
  expect(rows.find((row) => row.includes('Kolmas Kati'))).toContain('No email: daily limit reached');
  expect(await requestViewOf(second, 'Neljas Nele')).toContain('Pöördujale öeldi, et kirja ei tule');
});

test('the cap holds until midnight in Tallinn, then the next day starts afresh with its own warning', async () => {
  const app = startApp({ settings: { confirmationEmailsPerDay: 1 } });
  await signedInOperator(app);
  await sendRequest(app, { email: 'eeva@example.com' });
  await app.browser().post('/request', { ...validRequestForm, email: 'tiina@example.com' });
  expect(capWarnings(app)).toHaveLength(1);

  // 10:00 + 13:59 is 23:59 in Tallinn: still the same day.
  app.clock.advance({ hours: 13, minutes: 59 });
  await app.browser().post('/request', { ...validRequestForm, email: 'kati@example.com' });
  expect(app.outbox.to('kati@example.com')).toEqual([]);

  app.clock.advance({ minutes: 1 });
  await sendRequest(app, { email: 'nele@example.com' });
  await app.browser().post('/request', { ...validRequestForm, email: 'liis@example.com' });
  expect(app.outbox.to('liis@example.com')).toEqual([]);
  expect(capWarnings(app)).toHaveLength(2);
});

test('deleting a request does not give the day its confirmation email back', async () => {
  const app = startApp({ settings: { confirmationEmailsPerDay: 2 } });
  const operator = await signedInOperator(app);
  await sendRequest(app, { name: 'Esimene Eeva', email: 'eeva@example.com' });
  await sendRequest(app, { name: 'Teine Tiina', email: 'tiina@example.com' });

  const html = await (await operator.get('/triage')).text();
  const view = new RegExp(`href="([^"]*)">Teine Tiina</a>`).exec(html)![1]!;
  const ask = await (await operator.get(`${view}/delete`)).text();
  const deleteYes = /<form method="post" action="([^"]*)"/.exec(ask.slice(ask.indexOf('<main')))![1]!;
  await operator.post(deleteYes);
  expect((await unconfirmedRows(operator)).join(' ')).not.toContain('Teine Tiina');

  await app.browser().post('/request', { ...validRequestForm, email: 'kati@example.com' });

  expect(app.outbox.to('kati@example.com')).toEqual([]);
});

test('the cap page is in English too', async () => {
  const app = startApp();
  const html = await (await app.browser().get('/request/saved?lang=en')).text();

  expect(html).toContain('Your request is saved');
  expect(html).toContain('no email is coming this time');
  expect(html).toContain('You don’t need to do anything or send it again');
});

test('suspected spam is not counted against the cap and does not set it off', async () => {
  const app = startApp({ settings: { confirmationEmailsPerDay: 1 } });
  await signedInOperator(app);
  for (let n = 1; n <= 3; n++) {
    await app.browser().post('/request', { ...validRequestForm, email: `robot${n}@example.com`, reference: 'robot' });
  }

  await sendRequest(app);

  expect(capWarnings(app)).toEqual([]);
});

test('a request held by the cap can be confirmed by hand', async () => {
  const app = startApp({ settings: { confirmationEmailsPerDay: 1 } });
  const operator = await signedInOperator(app);
  await sendRequest(app, { email: 'eeva@example.com' });
  await app.browser().post('/request', { ...validRequestForm, name: 'Kolmas Kati', email: 'kati@example.com' });

  const html = await (await operator.get('/triage')).text();
  const view = new RegExp(`href="([^"]*)">Kolmas Kati</a>`).exec(html)![1]!;
  const action = /<form method="post" action="([^"]*confirm[^"]*)"/.exec(await (await operator.get(view)).text())![1]!;
  await operator.post(action);

  expect((await unconfirmedRows(operator)).join(' ')).not.toContain('Kolmas Kati');
});
