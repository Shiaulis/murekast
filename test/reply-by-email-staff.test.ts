import { expect, test } from 'vitest';
import type { Browser, TestApp } from './support/app.js';
import { assignRequest, newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { png } from './support/images.js';
import { gmailReply, outlookReply, receive, startAppWithReplies } from './support/inbound.js';
import { messagesOnRequestPage, requestPageLink, writeMessage, writeOnRequestPage } from './support/messages.js';
import { sendConfirmedRequest } from './support/requests.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

/**
 * Replying by email, step 2: whoever answers a request replies to
 * the "requester wrote" email, and the reply becomes their message to the
 * requester. No other staff email can be answered by email, so an
 * internal remark can't reach a requester by mistake.
 */

const hele = 'handler.hele@example.com';
const olev = 'operator.olev@example.com';
const mari = 'mari@example.com';

/** A To do request held by Hele, on which Mari wrote; the email Hele got about it. */
async function setUp(app: TestApp) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  const link = requestPageLink(app);
  await writeOnRequestPage(app.browser(), link, 'Kalender ei avane ikka.');
  const toHele = app.outbox.to(hele).at(-1)!;
  return { operator, handler, path, link, toHele };
}

/** The messages in the staff request view, each as one line, without the original email folded below it. */
async function messagesIn(staff: Browser, requestPath: string): Promise<string[]> {
  const html = await (await staff.get(requestPath)).text();
  return [...html.matchAll(/<li class="conversation-entry message">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!
      .replace(/<details class="original-email">[\s\S]*?<\/details>/, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

async function unpostedOnTriage(operator: Browser): Promise<string[]> {
  const html = await (await operator.get('/triage')).text();
  return [...html.matchAll(/<li class="unposted-email">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

test('the "requester wrote" email can be answered by email, from the handler\'s own reply address', async () => {
  const app = startAppWithReplies();
  const { toHele } = await setUp(app);
  const toMari = app.outbox.to(mari).at(-1)!;

  expect(toHele.subject).toMatch(/^Uus sõnum pöördujalt/);
  expect(toHele.replyTo).toMatch(/^reply\+[0-9a-f]{32}@reply\.murekast\.example\.com$/);
  expect(toHele.replyTo).not.toBe(toMari.replyTo);
  expect(toHele.text).toContain('Sellele kirjale vastates saadad sõnumi pöördujale: ta näeb seda. Märkuse jaoks ava pöördumine.');
});

test('every other staff email keeps the operator as Reply-To', async () => {
  const app = startAppWithReplies();
  await setUp(app);

  const staffEmails = app.outbox.emails.filter((email) => email.to !== mari && !email.subject.startsWith('Uus sõnum pöördujalt'));
  expect(staffEmails.map((email) => email.subject)).toEqual(
    expect.arrayContaining([expect.stringMatching(/^Uus pöördumine/), expect.stringMatching(/^Sulle määrati/)]),
  );
  for (const email of staffEmails) {
    expect(email.replyTo).toBe('operator@example.com');
    expect(email.text).not.toContain('Sellele kirjale vastates');
  }
});

test('the handler\'s reply becomes their message to the requester, who gets it by email as usual', async () => {
  const app = startAppWithReplies();
  const { handler, path, link, toHele } = await setUp(app);
  const before = app.outbox.emails.length;

  const posted = await receive(app, { from: hele, to: toHele.replyTo, text: gmailReply('et', 'Proovi palun Chrome’iga.\nKas siis avaneb?') });

  expect(posted.status).toBe(200);
  const messages = await messagesIn(handler, path);
  expect(messages.at(-1)).toMatch(/^Sõnum Hele Handler .* Proovi palun Chrome’iga\. Kas siis avaneb\? saadetud e-kirjaga$/);
  expect((await messagesOnRequestPage(app.browser(), link)).at(-1)).toMatch(/^Hele Handler .* Proovi palun Chrome’iga\. Kas siis avaneb\?$/);

  const emails = app.outbox.emails.slice(before);
  expect(emails).toHaveLength(1);
  expect(emails[0]!.to).toBe(mari);
  expect(emails[0]!.text).toContain('Hele Handler kirjutas sinu pöördumise kohta: Proovi palun Chrome’iga.');
  expect(emails[0]!.text).not.toContain('Tartu ringkond');
  // Mari's own reply address, so her answer comes back to the request too.
  expect(emails[0]!.replyTo).not.toBe(toHele.replyTo);
  await receive(app, { from: mari, to: emails[0]!.replyTo, text: outlookReply('et', 'Chrome’iga avaneb, aitäh!') });
  expect((await messagesIn(handler, path)).at(-1)).toContain('Chrome’iga avaneb, aitäh!');
});

test('an operator answers by email while the request is New, signed with their own name', async () => {
  const app = startAppWithReplies();
  const operator = await signedInOperator(app);
  await sendConfirmedRequest(app);
  const path = newestRequestPath(app);
  await writeOnRequestPage(app.browser(), requestPageLink(app), 'Kas keegi vaatab?');
  const toOlev = app.outbox.to(olev).at(-1)!;
  expect(toOlev.subject).toMatch(/^Uus sõnum pöördujalt/);

  await receive(app, { from: olev, to: toOlev.replyTo, text: outlookReply('en', 'Yes, we will look at it today.') });

  expect((await messagesIn(operator, path)).at(-1)).toMatch(/^Sõnum Olev Operaator .* Yes, we will look at it today\./);
  expect(app.outbox.to(mari).at(-1)!.text).toContain('Olev Operaator kirjutas');
});

test('a reply to an old email, after the request went to another handler, is not posted', async () => {
  const app = startAppWithReplies();
  const { operator, path, link, toHele } = await setUp(app);
  await signedInHandler(app, { email: 'kati@example.com', displayName: 'Kati' });
  await operator.post(`${path}/unassign`);
  await assignRequest(operator, path, 'Kati');
  const before = app.outbox.to(mari).length;

  await receive(app, { from: hele, to: toHele.replyTo, text: 'Vaatan homme.' });

  expect((await messagesOnRequestPage(app.browser(), link)).join()).not.toContain('Vaatan homme.');
  expect(app.outbox.to(mari)).toHaveLength(before);
  expect((await unpostedOnTriage(operator))[0]).toContain('Saatja ei vasta enam sellele pöördumisele.');
});

test('the handler\'s reply address takes replies only from the handler', async () => {
  const app = startAppWithReplies();
  const { operator, link, toHele } = await setUp(app);
  const before = app.outbox.to(mari).length;

  // Her own private address, and the requester with a forwarded email.
  await receive(app, { from: 'hele.kodus@example.com', to: toHele.replyTo, text: 'Kodust.' });
  await receive(app, { from: mari, to: toHele.replyTo, text: 'Kirjutan Hele aadressile.' });

  expect((await messagesOnRequestPage(app.browser(), link)).join()).not.toMatch(/Kodust|Hele aadressile/);
  expect(app.outbox.to(mari)).toHaveLength(before);
  const unposted = await unpostedOnTriage(operator);
  expect(unposted).toHaveLength(2);
  for (const line of unposted) expect(line).toContain('Saatja pole see, kellele vastamisaadress tehti.');
});

test('an out-of-office reply from the handler never reaches the requester', async () => {
  const app = startAppWithReplies();
  const { operator, link, toHele } = await setUp(app);
  const before = app.outbox.emails.length;

  await receive(app, { from: hele, to: toHele.replyTo, subject: 'Automaatne vastus: Uus sõnum pöördujalt', text: 'Olen puhkusel kuni 4. jaanuarini.' });
  await receive(app, { from: hele, to: toHele.replyTo, subject: 'Automatic reply: New message', text: 'I am away.' });
  await receive(app, { from: hele, to: toHele.replyTo, text: 'Olen eemal.', headers: [{ name: 'Auto-Submitted', value: 'auto-replied' }] });

  expect((await messagesOnRequestPage(app.browser(), link)).join()).not.toMatch(/puhkusel|away|eemal/);
  expect(app.outbox.emails).toHaveLength(before);
  expect(await unpostedOnTriage(operator)).toEqual([]);
});

test('files in a handler\'s reply are not passed on, and the message says so; a signature logo is left out', async () => {
  const app = startAppWithReplies();
  const { handler, path, link, toHele } = await setUp(app);

  await receive(app, {
    from: hele,
    to: toHele.replyTo,
    text: 'Juhend on lisatud.',
    attachments: [
      { filename: 'juhend.pdf', contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.7') },
      { filename: 'logo.png', contentType: 'image/png', bytes: new Uint8Array(await png().arrayBuffer()), contentId: 'logo@example.com' },
    ],
  });

  const onPage = (await messagesOnRequestPage(app.browser(), link)).at(-1)!;
  expect(onPage).toContain('Juhend on lisatud. (E-kirjaga lisatud faili siin ei näidata: juhend.pdf)');
  expect(onPage).not.toContain('logo.png');
  const view = await (await handler.get(path)).text();
  expect(view).not.toContain('message-images');
});

test('an email whose sender\'s domain disowns it is not posted, from the requester or from staff', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, link, toHele } = await setUp(app);
  await writeMessage(handler, path, 'Mis brauserit kasutad?');
  const toMari = app.outbox.to(mari).at(-1)!;

  await receive(app, { from: hele, to: toHele.replyTo, text: 'Võltsitud Hele.', dmarc: 'fail' });
  await receive(app, { from: mari, to: toMari.replyTo, text: 'Võltsitud Mari.', dmarc: 'fail' });

  expect((await messagesOnRequestPage(app.browser(), link)).join()).not.toContain('Võltsitud');
  const unposted = await unpostedOnTriage(operator);
  expect(unposted).toHaveLength(2);
  for (const line of unposted) expect(line).toContain('(DMARC)');
});
