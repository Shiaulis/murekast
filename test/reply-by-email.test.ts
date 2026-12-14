import { expect, test } from 'vitest';
import { startApp, type Browser, type TestApp } from './support/app.js';
import { assignRequest, newestRequestPath, sendAssignedRequest } from './support/assign.js';
import { jpeg, mb, png } from './support/images.js';
import {
  appleMailReply,
  appleMailReplyWithPastedImage,
  gmailReply,
  inboundWebhook,
  outlookHtmlReply,
  outlookReply,
  receive,
  replyDomain,
  startAppWithReplies,
} from './support/inbound.js';
import { messagesOnRequestPage, requestPageLink, writeMessage } from './support/messages.js';
import { sendRequest } from './support/requests.js';
import { signedInHandler, signedInOperator } from './support/staff.js';

/**
 * Replying by email, step 1: the requester answers an email about
 * their request with Reply, and the reply becomes a message on it. Off
 * unless the reply domain and the webhook secret are set.
 */

const hele = 'handler.hele@example.com';
const mari = 'mari@example.com';

/** A To do request held by Hele, and the message email Mari got about it. */
async function setUp(app: TestApp) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler' });
  const path = await sendAssignedRequest(app, operator, 'Hele Handler');
  await writeMessage(handler, path, 'Mis brauserit kasutad?');
  const email = app.outbox.to(mari).at(-1)!;
  return { operator, handler, path, link: requestPageLink(app), email, replyTo: email.replyTo };
}

/** The same with an English request: sent from the form in English. */
async function setUpInEnglish(app: TestApp) {
  const operator = await signedInOperator(app);
  const handler = await signedInHandler(app, { email: hele, displayName: 'Hele Handler', language: 'en' });
  const link = await sendRequest(app, {}, '/request?lang=en');
  await app.browser().get(link);
  const path = newestRequestPath(app);
  await assignRequest(operator, path, 'Hele Handler');
  await writeMessage(handler, path, 'Which browser do you use?');
  const email = app.outbox.to(mari).at(-1)!;
  return { operator, handler, path, link, email, replyTo: email.replyTo };
}

/**
 * The messages in the staff request view, each as one line: label, who,
 * time, text, and "sent by email" for one that came by email. Without the
 * original email folded below it.
 */
async function messagesIn(staff: Browser, requestPath: string): Promise<string[]> {
  const html = await (await staff.get(requestPath)).text();
  return [...html.matchAll(/<li class="conversation-entry message">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!
      .replace(/<details class="original-email">[\s\S]*?<\/details>/, '')
      .replace(/<p class="message-images">[\s\S]*?<\/p>/, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

async function statusOf(browser: Browser, path: string): Promise<string | undefined> {
  const html = await (await browser.get(path)).text();
  return html.match(/<p class="request-status">[^<]*<strong>([^<]*)<\/strong>/)?.[1];
}

/** The unposted emails on the triage list, each as one line of text. */
async function unpostedOnTriage(operator: Browser): Promise<string[]> {
  const html = await (await operator.get('/triage')).text();
  return [...html.matchAll(/<li class="unposted-email">([\s\S]*?)<\/li>/g)].map((entry) =>
    entry[1]!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

// Off unless set up

test('while replying by email is off, the inbound address is not there and every email keeps the operator as Reply-To', async () => {
  const app = startApp();
  const { email } = await setUp(app);

  expect(email.replyTo).toBe('operator@example.com');
  expect(email.headers).toBeUndefined();
  expect(email.text).toContain('kasuta nuppu: ära vasta sellele kirjale');

  const posted = await receive(app, { from: mari, to: `reply+${'a'.repeat(32)}@${replyDomain}`, text: 'Aitäh!' });
  expect(posted.status).toBe(404);
  const unsigned = await receive(app, { from: mari, to: 'x@example.com' }, { signature: null });
  expect(unsigned.status).toBe(404);
});

// Sending

test('an email to the requester carries their reply address, the thread headers and the new line', async () => {
  const app = startAppWithReplies();
  const { email, handler, path } = await setUp(app);

  expect(email.replyTo).toMatch(new RegExp(`^reply\\+[0-9a-f]{32}@${replyDomain.replace(/\./g, '\\.')}$`));
  expect(email.text).toContain('Kui tahad meile kirjutada, vasta sellele kirjale või kasuta nuppu.');
  expect(email.text).not.toContain('ära vasta');
  const token = email.replyTo.slice('reply+'.length, 'reply+'.length + 32);
  expect(email.headers).toEqual({
    'Message-ID': expect.stringMatching(new RegExp(`^<[0-9a-f]{32}@${replyDomain.replace(/\./g, '\\.')}>$`)),
    'In-Reply-To': `<${token}@${replyDomain}>`,
    References: `<${token}@${replyDomain}>`,
  });

  // The next email to her about the request: the same address and thread, a new Message-ID.
  await handler.post(`${path}/status`, { status: 'done', note: 'Parandatud.' });
  const done = app.outbox.to(mari).at(-1)!;
  expect(done.subject).not.toBe(email.subject);
  expect(done.replyTo).toBe(email.replyTo);
  expect(done.headers!['In-Reply-To']).toBe(email.headers!['In-Reply-To']);
  expect(done.headers!['Message-ID']).not.toBe(email.headers!['Message-ID']);
  expect(done.text).toContain('vasta sellele kirjale või kasuta nuppu');
});

test('emails to staff and the "Confirm your request" email keep the operator as Reply-To', async () => {
  const app = startAppWithReplies();
  await setUp(app);

  const others = app.outbox.emails.filter((email) => !email.subject.startsWith('Uus sõnum sinu') && email.to !== mari);
  expect(others.length).toBeGreaterThan(0);
  for (const email of others) {
    expect(email.replyTo).toBe('operator@example.com');
    expect(email.headers).toBeUndefined();
  }
  const confirm = app.outbox.to(mari)[0]!;
  expect(confirm.replyTo).toBe('operator@example.com');
  expect(confirm.headers).toBeUndefined();
});

test('requests get different reply addresses', async () => {
  const app = startAppWithReplies();
  const { replyTo, handler } = await setUp(app);
  const operator = await signedInOperator(app, { email: 'operator.ott@example.com', displayName: 'Ott' });
  const second = await sendAssignedRequest(app, operator, 'Hele Handler', { email: 'jaan@example.com' }, 'operator.ott@example.com');
  await writeMessage(handler, second, 'Ja sina?');

  expect(app.outbox.to('jaan@example.com').at(-1)!.replyTo).not.toBe(replyTo);
});

// Receiving: Gmail, Outlook and Apple Mail, in Estonian and English

test.each([
  ['Gmail', gmailReply],
  ['Outlook', outlookReply],
  ['Apple Mail', appleMailReply],
] as const)('a %s reply in Estonian becomes a message without the quoted email and the signature', async (_app, reply) => {
  const app = startAppWithReplies();
  const { handler, path, link, replyTo } = await setUp(app);
  const before = app.outbox.emails.length;

  const posted = await receive(app, { from: mari, to: replyTo, text: reply('et', 'Firefoxi.\nJa ka Safarit proovisin.') });

  expect(posted.status).toBe(200);
  const messages = await messagesIn(handler, path);
  expect(messages).toHaveLength(2);
  expect(messages[1]).toMatch(/^Sõnum Mari Maasikas \(pöörduja\) .* Firefoxi\. Ja ka Safarit proovisin\. saadetud e-kirjaga/);
  expect(messages[1]).not.toContain('Mis brauserit');
  expect(messages[1]).not.toContain('Tartu ringkond');
  expect(messages[1]).not.toContain('iPhone');

  // On her own page too, as if she had written it there.
  const onPage = await messagesOnRequestPage(app.browser(), link);
  expect(onPage.at(-1)).toContain('Firefoxi. Ja ka Safarit proovisin.');

  // Hele gets the usual email about it.
  const emails = app.outbox.emails.slice(before);
  expect(emails).toHaveLength(1);
  expect(emails[0]!.to).toBe(hele);
  expect(emails[0]!.text).toContain('Firefoxi.');
});

test.each([
  ['Gmail', gmailReply],
  ['Outlook', outlookReply],
  ['Apple Mail', appleMailReply],
] as const)('a %s reply in English becomes a message without the quoted email', async (_app, reply) => {
  const app = startAppWithReplies();
  const { handler, path, replyTo, email } = await setUpInEnglish(app);
  expect(email.text).toContain('To write to us, reply to this email, or use the button.');

  await receive(app, { from: mari, to: replyTo, text: reply('en', 'Firefox, version 140.') });

  const messages = await messagesIn(handler, path);
  expect(messages[1]).toMatch(/^Message Mari Maasikas \(requester\) .* Firefox, version 140\. sent by email/);
  expect(messages[1]).not.toContain('Which browser');
});

test('an Outlook reply sent only as HTML becomes a message of its text', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUp(app);

  await receive(app, { from: mari, to: replyTo, text: null, html: outlookHtmlReply('Thanks & regards,\nit works now <3') });

  const messages = await messagesIn(handler, path);
  expect(messages[1]).toContain('Thanks &amp; regards, it works now &lt;3');
  expect(messages[1]).not.toContain('Monday');
  expect(messages[1]).not.toContain('p { margin');
});

test('staff can open the original email; the requester never sees it', async () => {
  const app = startAppWithReplies();
  const { handler, path, link, replyTo } = await setUp(app);

  await receive(app, { from: mari, to: replyTo, text: gmailReply('et', 'Firefoxi.') });

  const view = await (await handler.get(path)).text();
  const original = view.match(/<details class="original-email">([\s\S]*?)<\/details>/)?.[1] ?? '';
  expect(original).toContain('Näita algset e-kirja');
  expect(original).toContain('&gt; Mis brauserit kasutad?');
  expect(original).toContain('Tartu ringkond');

  const page = await (await app.browser().get(link)).text();
  expect(page).toContain('Firefoxi.');
  expect(page).not.toContain('Tartu ringkond');
  expect(page).not.toContain('algset');
  expect(page).not.toContain('e-kirjaga');
});

test('a reply on a Waiting request brings it back to To do', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUp(app);
  await handler.post(`${path}/status`, { status: 'waiting', note: '' });
  expect(await statusOf(handler, path)).toBe('Ootel');

  await receive(app, { from: mari, to: replyTo, text: 'Siin on vastus.' });

  expect(await statusOf(handler, path)).toBe('Teha');
});

test('the reply address and the sender are matched without regard to case', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUp(app);

  await receive(app, { from: 'Mari@Example.COM', to: replyTo.toUpperCase(), text: 'Suurtähtedega.' });

  expect((await messagesIn(handler, path))[1]).toContain('Suurtähtedega.');
});

// The webhook

test('a webhook without the right signature, or an old one, is refused and nothing is posted', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, replyTo } = await setUp(app);
  const before = app.outbox.emails.length;
  const sample = { from: mari, to: replyTo, text: 'Võltsitud.' };

  expect((await receive(app, sample, { signature: null })).status).toBe(401);
  expect((await receive(app, sample, { signature: 't=1,v1=00' })).status).toBe(401);
  const now = Math.floor(app.clock.now().getTime() / 1000);
  expect((await receive(app, sample, { signature: `t=${now},v1=${'0'.repeat(64)}` })).status).toBe(401);
  // Signed six minutes ago: a recorded webhook sent again.
  expect((await receive(app, sample, { signedAt: new Date(app.clock.now().getTime() - 6 * 60 * 1000) })).status).toBe(401);
  // Signed right, but the body changed after.
  const changed = await receive(app, sample, { changedAfterSigning: (body) => body.replace('Võltsitud.', 'Muudetud.') });
  expect(changed.status).toBe(401);
  // Signed right, and now.
  expect((await receive(app, { ...sample, text: 'Esimene.' })).status).toBe(200);

  expect(await messagesIn(handler, path)).toHaveLength(2);
  expect(await unpostedOnTriage(operator)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(before + 1);
});

test('the same email posted twice becomes one message and one email', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUp(app);
  const before = app.outbox.emails.length;

  const sample = { from: mari, to: replyTo, text: 'Ainult üks kord.', id: 'f1b0c5a2-0000-4000-8000-000000000001' };
  expect((await receive(app, sample)).status).toBe(200);
  expect((await receive(app, sample)).status).toBe(200);

  expect((await messagesIn(handler, path)).filter((message) => message.includes('Ainult üks kord.'))).toHaveLength(1);
  expect(app.outbox.emails).toHaveLength(before + 1);
});

test('other Lettermint events are answered and ignored', async () => {
  const app = startAppWithReplies();
  const posted = await receive(app, { from: mari, to: 'x@example.com' }, { body: JSON.stringify({ id: '1', event: 'inbound.rejected', data: {} }) });
  expect(posted.status).toBe(200);
});

// Not posted

test('a reply from another address is not posted: the operator sees it with the reason and can dismiss it', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, link, replyTo } = await setUp(app);
  const before = app.outbox.emails.length;

  const posted = await receive(app, { from: 'mari.teine@example.com', to: replyTo, subject: 'Re: brauser', text: 'Kirjutan teiselt aadressilt.' });

  expect(posted.status).toBe(200);
  expect(await messagesIn(handler, path)).toHaveLength(1);
  expect((await messagesOnRequestPage(app.browser(), link)).join()).not.toContain('teiselt');
  expect(app.outbox.emails).toHaveLength(before);
  const unposted = await unpostedOnTriage(operator);
  expect(unposted).toHaveLength(1);
  expect(unposted[0]).toContain('mari.teine@example.com');
  expect(unposted[0]).toContain('Mari Maasikas');
  expect(unposted[0]).toContain('Re: brauser');
  expect(unposted[0]).toContain('Saatja pole see, kellele vastamisaadress tehti.');
  expect(unposted[0]).toContain('Kirjutan teiselt aadressilt.');

  // A handler doesn't see the triage list at all.
  expect((await handler.get('/triage')).status).toBe(403);

  const triage = await (await operator.get('/triage')).text();
  const dismiss = triage.match(/action="(\/received-emails\/\d+\/dismiss)"/)![1]!;
  expect((await handler.post(dismiss)).status).toBe(403);
  await operator.post(dismiss);
  expect(await unpostedOnTriage(operator)).toEqual([]);
});

test('a reply to an address no request has is not posted', async () => {
  const app = startAppWithReplies();
  const { operator } = await setUp(app);

  await receive(app, { from: mari, to: `reply+${'0'.repeat(32)}@${replyDomain}`, text: 'Kellele see läheb?' });
  await receive(app, { from: mari, to: `info@${replyDomain}`, text: 'Üldine küsimus.' });

  const unposted = await unpostedOnTriage(operator);
  expect(unposted).toHaveLength(2);
  for (const line of unposted) expect(line).toContain('Vastamisaadress ei kuulu ühelegi pöördumisele.');
});

test('a reply with nothing left once the quote and signature are removed is not posted', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, replyTo } = await setUp(app);

  await receive(app, { from: mari, to: replyTo, text: gmailReply('et', '') });

  expect(await messagesIn(handler, path)).toHaveLength(1);
  expect((await unpostedOnTriage(operator))[0]).toContain('ei jäänud midagi alles');
});

test('auto-replies, bounces and spam from strangers are only logged: never posted, never shown', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, replyTo } = await setUp(app);
  const before = app.outbox.emails.length;

  const autoReply = { name: 'Auto-Submitted', value: 'auto-replied' };
  for (const sample of [
    { from: mari, to: replyTo, text: 'Olen puhkusel kuni 4. jaanuarini.', headers: [autoReply] },
    { from: mari, to: replyTo, text: 'Out of office', headers: [{ name: 'Precedence', value: 'bulk' }] },
    { from: mari, to: replyTo, text: 'Out of office', headers: [{ name: 'X-Autoreply', value: 'yes' }] },
    { from: 'mailer-daemon@example.com', to: replyTo, text: 'Delivery failed' },
    { from: mari, to: replyTo, text: 'Bounce', mailFrom: '' },
    { from: mari, to: replyTo, text: 'Bounce', headers: [{ name: 'Content-Type', value: 'multipart/report; report-type=delivery-status' }] },
    { from: 'myyja@example.com', to: replyTo, text: 'Osta kohe!', spam: true },
    { from: mari, to: `reply+${'0'.repeat(32)}@${replyDomain}`, text: 'Osta kohe!', spam: true },
  ]) {
    expect((await receive(app, sample)).status).toBe(200);
  }

  expect(await messagesIn(handler, path)).toHaveLength(1);
  expect(await unpostedOnTriage(operator)).toEqual([]);
  expect(app.outbox.emails).toHaveLength(before);
});

test('at most 5 emails an hour are taken for a request; the rest wait for the operator, and nobody is emailed', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, replyTo } = await setUp(app);
  const before = app.outbox.emails.length;

  for (let n = 1; n <= 7; n++) {
    await receive(app, { from: mari, to: replyTo, text: `Vastus ${n}.` });
    app.clock.advance({ minutes: 1 });
  }

  const messages = await messagesIn(handler, path);
  expect(messages).toHaveLength(1 + 5);
  expect(app.outbox.emails).toHaveLength(before + 5);
  const unposted = await unpostedOnTriage(operator);
  expect(unposted).toHaveLength(2);
  for (const line of unposted) expect(line).toContain('liiga palju');

  // An hour after the first, there is room again.
  app.clock.advance({ minutes: 60 });
  await receive(app, { from: mari, to: replyTo, text: 'Tund hiljem.' });
  expect((await messagesIn(handler, path)).at(-1)).toContain('Tund hiljem.');
});

test('a reply from the requester that Lettermint marked as spam waits for the operator instead of vanishing', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, replyTo } = await setUp(app);

  await receive(app, { from: mari, to: replyTo, text: 'Vaata seda linki: https://example.com/kalender', spam: true });

  expect(await messagesIn(handler, path)).toHaveLength(1);
  expect((await unpostedOnTriage(operator))[0]).toContain('Lettermint märkis selle rämpspostiks, kuigi saatja on õige.');
});

test('an email with an empty text part is read from its HTML', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUp(app);

  await receive(app, { from: mari, to: replyTo, text: '', html: outlookHtmlReply('Ainult HTML-is.') });

  expect((await messagesIn(handler, path))[1]).toContain('Ainult HTML-is.');
});

test('the sample email of Lettermint\'s "Send test event" is answered and ignored', async () => {
  const app = startAppWithReplies();
  const { operator, replyTo } = await setUp(app);
  const webhook = JSON.parse(inboundWebhook({ from: mari, to: replyTo, text: 'Test' }, app.clock.now())) as Record<string, unknown>;

  const posted = await receive(app, { from: mari, to: replyTo }, { body: JSON.stringify({ ...webhook, test: true }) });

  expect(posted.status).toBe(200);
  expect(await unpostedOnTriage(operator)).toEqual([]);
});

test('an email the app can\'t read is answered with 500, so Lettermint sends it again later', async () => {
  const app = startAppWithReplies();
  await setUp(app);

  const posted = await receive(app, { from: mari, to: 'x@example.com' }, { body: JSON.stringify({ id: '1', event: 'message.inbound', data: {} }) });

  expect(posted.status).toBe(500);
});

// Files

test('images come with the message, like the form takes them; other files are dropped with a line saying so', async () => {
  const app = startAppWithReplies();
  const { operator, handler, path, link, replyTo } = await setUp(app);
  const bytes = async (file: File) => new Uint8Array(await file.arrayBuffer());

  await receive(app, {
    from: mari,
    to: replyTo,
    text: appleMailReply('et', 'Kuvatõmmis on lisatud.'),
    attachments: [
      { filename: 'screenshot.png', contentType: 'image/png', bytes: await bytes(png()) },
      { filename: null, contentType: 'image/jpeg', bytes: await bytes(jpeg()) },
      { filename: 'arve.pdf', contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.7') },
      { filename: 'suur.jpg', contentType: 'image/jpeg', bytes: await bytes(jpeg('suur.jpg', { size: 10 * mb + 1 })) },
      { filename: 'vale.png', contentType: 'image/png', bytes: new TextEncoder().encode('<html>') },
    ],
  });

  const message = (await messagesIn(handler, path))[1]!;
  expect(message).toContain('Kuvatõmmis on lisatud.');
  expect(message).toContain('(E-kirjaga tulid pildid: screenshot.png, image.jpg)');
  expect(message).toContain('ei salvestatud, sest vastu võetakse ainult pilte (PNG, JPG, HEIC, kuni 10 MB): arve.pdf, suur.jpg, vale.png)');
  // The requester sees the same lines on her page.
  expect((await messagesOnRequestPage(app.browser(), link)).at(-1)).toContain('arve.pdf');

  const view = await (await handler.get(path)).text();
  const images = [...view.matchAll(/href="(\/requests\/\d+\/message-images\/\d+)"/g)].map((match) => match[1]!);
  expect(images).toHaveLength(2);
  const first = await handler.get(images[0]!);
  expect(first.status).toBe(200);
  expect(first.headers.get('Content-Type')).toBe('image/png');
  expect(first.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect((await operator.get(images[1]!)).headers.get('Content-Type')).toBe('image/jpeg');

  // Nobody else gets them: another handler, nobody signed in, or under another request's address.
  const other = await signedInHandler(app, { email: 'teine@example.com', displayName: 'Teine' });
  expect((await other.get(images[0]!)).status).toBe(404);
  const stranger = app.browser();
  await stranger.get(images[0]!);
  expect(stranger.location).toMatch(/^\/sign-in/);
  expect((await operator.get(images[0]!.replace(/\/requests\/\d+\//, '/requests/999999/'))).status).toBe(404);
});

test('an email with only a file that is not kept still reaches the handler, saying so', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUp(app);

  await receive(app, {
    from: mari,
    to: replyTo,
    text: '',
    attachments: [{ filename: 'arve.pdf', contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.7') }],
  });

  expect((await messagesIn(handler, path))[1]).toContain('arve.pdf');
});

test('the line a mail app leaves where a pasted picture sat is removed; the picture is named once', async () => {
  const app = startAppWithReplies();
  const { handler, path, link, replyTo } = await setUpInEnglish(app);
  const pasted = new Uint8Array(await png().arrayBuffer());

  await receive(app, {
    from: mari,
    to: replyTo,
    text: appleMailReplyWithPastedImage('en', 'This is what I see.\n\n[Step 2]\n\nIt stops there.', 'PastedGraphic-1.png'),
    attachments: [
      { filename: 'PastedGraphic-1.png', contentType: 'image/png', bytes: pasted, contentId: 'A1B2C3@example.com' },
      { filename: 'notes.pdf', contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.7') },
    ],
  });

  // The typed text, with the writer's own bracketed line, then the app's lines: the file name once.
  const onPage = (await messagesOnRequestPage(app.browser(), link)).at(-1)!;
  expect(onPage).not.toContain('[PastedGraphic-1.png]');
  expect(onPage).toContain('[Step 2]');
  const message = (await messagesIn(handler, path))[1]!;
  expect(message).toContain('This is what I see. [Step 2] It stops there. (Image sent by email: PastedGraphic-1.png) (A file sent by email was not kept');
  expect(message.split('PastedGraphic-1.png')).toHaveLength(2);

  // The original email is shown as it arrived.
  const view = await (await handler.get(path)).text();
  expect(view.match(/<details class="original-email">[\s\S]*?<\/details>/)![0]).toContain('[PastedGraphic-1.png]');
});

test('the line naming a file that was not kept is removed the same way', async () => {
  const app = startAppWithReplies();
  const { handler, path, replyTo } = await setUpInEnglish(app);

  await receive(app, {
    from: mari,
    to: replyTo,
    text: '[notes.pdf]\n\nSee the file.\n',
    attachments: [{ filename: 'notes.pdf', contentType: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.7') }],
  });

  const message = (await messagesIn(handler, path))[1]!;
  expect(message).not.toContain('[notes.pdf]');
  expect(message).toContain('See the file. (A file sent by email was not kept');
});
