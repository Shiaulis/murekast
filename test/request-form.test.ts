import { expect, test } from 'vitest';
import { startApp } from './support/app.js';

/** A form a requester could send, with every field filled in correctly. */
const validForm = {
  name: 'Mari Maasikas',
  email: 'mari@example.com',
  topic: 'website',
  priority: 'major',
  description: 'Kodulehe üritustekalender ei avane.',
};

/** The request page link: the app's address, `/r/`, then a long random secret. */
const requestPageLink = /^https:\/\/murekast\.example\.com\/r\/[A-Za-z0-9_-]{43}$/;

test('an empty form is refused with an error at every field, and no email is sent', async () => {
  const { browser, outbox } = startApp();

  const response = await browser().post('/request', {});
  const html = await response.text();

  expect(response.status).toBe(422);
  for (const field of ['name', 'email', 'topic', 'priority', 'description']) {
    expect(html).toContain(`id="${field}-error"`);
  }
  expect(html).toContain('Kirjuta oma nimi.');
  expect(outbox.emails).toEqual([]);
});

test('a field with only spaces counts as empty', async () => {
  const { browser } = startApp();

  const html = await (await browser().post('/request', { ...validForm, name: '   ' })).text();

  expect(html).toContain('id="name-error"');
  expect(html).not.toContain('id="email-error"');
});

test('an invalid email is refused, and everything typed is kept', async () => {
  const { browser, outbox } = startApp();

  const response = await browser().post('/request', { ...validForm, email: 'mari at example' });
  const html = await response.text();

  expect(response.status).toBe(422);
  expect(html).toContain('id="email-error"');
  expect(html).toContain('Kontrolli e-posti aadressi');
  expect(html).not.toContain('id="name-error"');
  expect(html).toContain('value="Mari Maasikas"');
  expect(html).toContain('value="mari at example"');
  expect(html).toContain('Kodulehe üritustekalender ei avane.');
  expect(html).toMatch(/value="website" checked/);
  expect(html).toMatch(/value="major" checked/);
  expect(outbox.emails).toEqual([]);
});

test('a topic or priority that is not on the form is refused', async () => {
  const { browser, outbox } = startApp();

  const html = await (
    await browser().post('/request', { ...validForm, topic: 'gardening', priority: 'whenever' })
  ).text();

  expect(html).toContain('id="topic-error"');
  expect(html).toContain('id="priority-error"');
  // Each radio button carries the error, so a screen reader reads it on entering the group.
  expect(html).toMatch(/name="topic" value="website"[^>]*aria-invalid="true" aria-describedby="topic-error"/);
  expect(html).toMatch(/name="priority" value="urgent"[^>]*aria-invalid="true" aria-describedby="priority-error"/);
  expect(outbox.emails).toEqual([]);
});

test('text that looks like HTML is shown as text, never run', async () => {
  const { browser } = startApp();

  const html = await (
    await browser().post('/request', { ...validForm, email: '', name: '<script>alert(1)</script>' })
  ).text();

  expect(html).not.toContain('<script>alert(1)</script>');
  expect(html).toContain('&lt;script&gt;');
});

test('the form has every field, the priority hints and the warning about passwords', async () => {
  const { browser } = startApp();

  const response = await browser().get('/request');
  const html = await response.text();

  expect(response.status).toBe(200);
  for (const field of ['name', 'email', 'topic', 'priority', 'description']) {
    expect(html).toContain(`name="${field}"`);
  }
  expect(html).toMatch(/<p class="form-note" role="note" id="description-note">Ära saada paroole/);
  expect(html).toMatch(/<textarea[^>]*aria-describedby="description-hint description-note"/);
  for (const topic of ['E-post ja kontod', 'Tarkvara', 'Veebileht', 'Idee või tagasiside', 'Muu']) {
    expect(html).toContain(topic);
  }
  expect(html).toContain('Kiire');
  expect(html).toContain('Ma ei saa üldse töötada');
  expect(html).toContain('Oluline');
  expect(html).toContain('Tavaline');
  expect(html).toContain('Häirib, aga saan hakkama');
});

test('the form asks what it is about first, then how to reach you, then the details and the image last', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/request?lang=en')).text();
  const at = (text: string) => html.indexOf(text);

  expect(at('What is it about?')).toBeGreaterThan(-1);
  expect(at('What is it about?')).toBeLessThan(at('How we reach you'));
  expect(at('How we reach you')).toBeLessThan(at('Tell us more'));
  expect(at('name="topic"')).toBeLessThan(at('name="name"'));
  expect(at('name="email"')).toBeLessThan(at('name="description"'));
  expect(at('name="description"')).toBeLessThan(at('name="image"'));
  expect(html).toContain('<button type="submit">Send request</button>');
  expect(html).toContain('Next, you get an email to confirm it.');
});

test('each topic and priority is a card with an icon to pick', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/request')).text();

  expect(html).not.toContain('<select');
  for (const topic of ['email-accounts', 'software', 'website', 'idea-feedback', 'other']) {
    expect(html).toMatch(new RegExp(`<input type="radio" name="topic" value="${topic}"`));
  }
  expect(html.match(/class="choice"/g)).toHaveLength(8);
  expect(html.match(/<svg[^>]*aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(8);
});

test('a topic the app has no icon for still gets one', async () => {
  const { browser } = startApp({
    settings: { topics: [{ key: 'garden', name: { et: 'Aed', en: 'Garden' } }] },
  });

  const html = await (await browser().get('/request')).text();
  const card = html.slice(html.indexOf('value="garden"'), html.indexOf('Aed'));

  expect(card).toContain('<svg');
});

test('the form works in English', async () => {
  const { browser } = startApp();

  const html = await (await browser().get('/request?lang=en')).text();

  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Do not send passwords');
  expect(html).toContain('Email &amp; accounts');
  expect(html).toContain('Urgent');
  expect(html).toContain('I can’t work at all');
  expect(html).toContain('Annoying, but I can manage');
});

test('the topics come from the settings', async () => {
  const { browser, outbox } = startApp({
    settings: { topics: [{ key: 'printers', name: { et: 'Printerid', en: 'Printers' } }] },
  });
  const requester = browser();

  const html = await (await requester.get('/request')).text();
  expect(html).toContain('Printerid');
  expect(html).not.toContain('Veebileht');

  const refused = await requester.post('/request', validForm);
  expect(refused.status).toBe(422);

  await requester.post('/request', { ...validForm, topic: 'printers' });
  expect(outbox.emails).toHaveLength(1);
});

test('after sending, the requester is told to check their email', async () => {
  const { browser } = startApp();
  const requester = browser();

  const response = await requester.post('/request', validForm);
  const html = await response.text();

  expect(response.status).toBe(200);
  expect(requester.location).toMatch(/^\/request\/sent/);
  expect(html).toContain('Kontrolli oma e-posti');
});

test('the requester gets one "Confirm your request" email, with Reply-To the operator', async () => {
  const { browser, outbox } = startApp();

  await browser().post('/request', validForm);

  expect(outbox.emails).toHaveLength(1);
  const email = outbox.last();
  expect(email.to).toBe('mari@example.com');
  expect(email.replyTo).toBe('operator@example.com');
  expect(email.language).toBe('et');
  expect(email.subject).toContain('Kinnita oma pöördumine');
  expect(email.subject).toContain('Oluline');
  expect(email.links[0]).toMatch(requestPageLink);
  expect(email.text).toContain('Mari Maasikas');
  expect(email.text).toContain('Veebileht');
  expect(email.text).toContain('Kodulehe üritustekalender ei avane.');
  expect(email.text).toContain('Ära vasta sellele kirjale');
  expect(email.html).not.toMatch(/(src|href)="(?!https:\/\/murekast\.example\.com\/)/);
});

test('each request gets its own request page link', async () => {
  const { browser, outbox } = startApp();

  await browser().post('/request', validForm);
  await browser().post('/request', { ...validForm, email: 'kati@example.com' });

  const [first, second] = outbox.emails.map((email) => email.links[0]);
  expect(first).toMatch(requestPageLink);
  expect(second).toMatch(requestPageLink);
  expect(first).not.toBe(second);
});

test('a request sent in English gets its email and pages in English', async () => {
  const { browser, outbox } = startApp();
  const requester = browser();

  const form = await (await requester.get('/request?lang=en')).text();
  expect(form).toContain('action="/request?lang=en"');

  const sent = await (await requester.post('/request?lang=en', { ...validForm, priority: 'urgent' })).text();
  expect(sent).toContain('<html lang="en">');
  expect(sent).toContain('Check your email');

  const email = outbox.last();
  expect(email.language).toBe('en');
  expect(email.subject).toContain('Confirm your request');
  expect(email.subject).toContain('Urgent');
  expect(email.text).toContain('Website');
  expect(email.text).toContain('Do not reply to this email');
});

test('errors are shown in the language the form is in', async () => {
  const { browser } = startApp();

  const html = await (await browser().post('/request?lang=en', {})).text();

  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Write your name.');
});

test('the form is ready for a phone and loads nothing from outside the app', async () => {
  const { browser } = startApp();
  const visitor = browser();

  for (const path of ['/request', '/request/sent']) {
    const html = await (await visitor.get(path)).text();
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1"');
    expect(html).not.toMatch(/(src|href|action)="(https?:)?\/\//);
  }

  const form = await (await visitor.get('/request')).text();
  expect(form).toMatch(/<input[^>]*type="email"[^>]*name="email"|<input[^>]*name="email"[^>]*type="email"/);

  const stylesheet = await (await visitor.get('/app.css')).text();
  expect(stylesheet).toContain('request-form.css');
  expect(stylesheet).not.toMatch(/@import|url\(/);
});

test('with no email domains set, an email from any domain is accepted', async () => {
  const { browser, outbox } = startApp({ settings: { allowedEmailDomains: [] } });

  const response = await browser().post('/request', { ...validForm, email: 'mari@anywhere.example.org' });

  expect(response.status).toBe(200);
  expect(outbox.emails).toHaveLength(1);
});

test('with email domains set, an email from another domain is refused, and everything typed is kept', async () => {
  const { browser, outbox } = startApp({ settings: { allowedEmailDomains: ['example.com', 'example.ee'] } });

  const response = await browser().post('/request', { ...validForm, email: 'mari@example.org' });
  const html = await response.text();

  expect(response.status).toBe(422);
  expect(html).toContain('id="email-error"');
  expect(html).toContain('Selle aadressiga ei saa pöördumist saata. Kasuta aadressi, mis lõpeb: @example.com, @example.ee');
  expect(html).toContain('value="mari@example.org"');
  expect(html).toContain('value="Mari Maasikas"');
  expect(html).toContain('Kodulehe üritustekalender ei avane.');
  expect(html).not.toContain('id="name-error"');
  expect(outbox.emails).toEqual([]);

  const english = await (await browser().post('/request?lang=en', { ...validForm, email: 'mari@example.org' })).text();
  expect(english).toContain('Requests can’t be sent from this address. Use one that ends in: @example.com, @example.ee');
});

test('allowed email domains match whatever the case, but only exactly', async () => {
  const { browser, outbox } = startApp({ settings: { allowedEmailDomains: ['liit.example'] } });

  for (const email of ['mari@liit.example', 'Kati@LIIT.Example']) {
    const response = await browser().post('/request', { ...validForm, email });
    expect(response.status, email).toBe(200);
  }
  expect(outbox.emails).toHaveLength(2);

  for (const email of ['mari@abi.liit.example', 'mari@naisliit.example', 'mari@liit.example.org']) {
    const html = await (await browser().post('/request', { ...validForm, email })).text();
    expect(html, email).toContain('Selle aadressiga ei saa pöördumist saata.');
  }
  expect(outbox.emails).toHaveLength(2);
});

test('an invalid email gets the invalid-address error, not the domain error', async () => {
  const { browser } = startApp({ settings: { allowedEmailDomains: ['example.com'] } });

  const html = await (await browser().post('/request', { ...validForm, email: 'mari at example' })).text();

  expect(html).toContain('Kontrolli e-posti aadressi');
  expect(html).not.toContain('Selle aadressiga ei saa pöördumist saata.');
});
