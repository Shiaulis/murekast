import { randomUUID } from 'node:crypto';
import { lettermintSignature } from '../../src/lettermint-inbound.js';
import type { Settings } from '../../src/settings.js';
import { startApp, type TestApp } from './app.js';

/**
 * Replying by email in tests: an app with it on, and emails posted to
 * its inbound webhook the way Lettermint posts them, signed with the test
 * secret. The sample replies are shaped like Gmail, Outlook and Apple Mail
 * replies; every name and address in them is made up.
 *
 *   const app = startAppWithReplies();
 *   ... an email to the requester, with its reply address in `replyTo`
 *   await receive(app, { from: 'mari@example.com', to: email.replyTo, text: gmailReply('et', 'Aitäh!') });
 */

export const replyDomain = 'reply.murekast.example.com';
const webhookSecret = 'whsec_dGVzdC1zZWNyZXQtb25seS1mb3ItdGVzdHM';

export const replySettings: Partial<Settings> = { replyByEmail: { domain: replyDomain, webhookSecret } };

export function startAppWithReplies(settings: Partial<Settings> = {}): TestApp {
  return startApp({ settings: { ...replySettings, ...settings } });
}

/** One received email, as the test describes it. Anything left out gets a usual value. */
export interface SampleEmail {
  from: string;
  /** The address it was sent to: the envelope recipient and the To header. */
  to: string;
  subject?: string;
  text?: string | null;
  html?: string | null;
  headers?: { name: string; value: string }[];
  /** `contentId` marks one shown inside the email, such as a signature's logo. */
  attachments?: { filename: string | null; contentType: string; bytes?: Uint8Array; contentId?: string }[];
  /** The DMARC result Lettermint reports. Defaults to a pass. */
  dmarc?: string;
  /** The envelope sender. Defaults to `from`; empty for a bounce. */
  mailFrom?: string;
  spam?: boolean;
  /** Lettermint's id of the email. A new one unless given, so the same id posts the same email again. */
  id?: string;
}

/** The webhook Lettermint posts for an email, as JSON (https://lettermint.co/docs/platform/webhooks/events). */
export function inboundWebhook(sample: SampleEmail, at: Date): string {
  const local = sample.to.split('@')[0]!;
  const plus = local.indexOf('+');
  return JSON.stringify({
    id: randomUUID(),
    event: 'message.inbound',
    timestamp: at.toISOString(),
    data: {
      route: 'murekast-replies',
      message_id: sample.id ?? randomUUID(),
      envelope: { remote_ip: '192.0.2.10', remote_hostname: 'mail.example.com', helo: 'mail.example.com', mail_from: sample.mailFrom ?? sample.from },
      from: { email: sample.from, name: 'Mari Maasikas', subaddress: null },
      to: [{ email: sample.to, name: null, subaddress: plus === -1 ? null : local.slice(plus + 1) }],
      cc: [],
      recipient: sample.to,
      subaddress: plus === -1 ? null : local.slice(plus + 1),
      reply_to: null,
      subject: sample.subject ?? 'Re: Uus sõnum sinu pöördumise kohta [Kõrge]',
      date: at.toISOString(),
      body: { text: sample.text === undefined ? 'Aitäh!' : sample.text, html: sample.html ?? null },
      tag: null,
      tags: [],
      headers: [
        { name: 'Message-ID', value: `<${randomUUID()}@mail.example.com>` },
        { name: 'MIME-Version', value: '1.0' },
        ...(sample.headers ?? []),
      ],
      authentication_results: {
        dkim: { result: 'pass', domain: 'example.com' },
        dmarc: { result: sample.dmarc ?? 'pass', domain: 'example.com', policy: 'none' },
        spf: { result: 'pass', domain: 'example.com' },
        arc: null,
        sender: { authenticated: true, method: 'dkim' },
      },
      attachments: (sample.attachments ?? []).map((attachment) => ({
        filename: attachment.filename,
        content_type: attachment.contentType,
        size: attachment.bytes?.byteLength ?? null,
        content_id: attachment.contentId ?? null,
        content: attachment.bytes ? Buffer.from(attachment.bytes).toString('base64') : null,
      })),
      is_spam: sample.spam ?? false,
      spam_score: sample.spam ? 9.5 : 0.1,
      spam_symbols: [],
    },
  });
}

/**
 * Posts an email to the inbound webhook as Lettermint would: signed now,
 * by the test clock. `signature` replaces the header; `signedAt` signs at
 * another time; `changedAfterSigning` changes the body once it is signed.
 */
export async function receive(
  app: TestApp,
  sample: SampleEmail,
  options: { body?: string; signature?: string | null; signedAt?: Date; changedAfterSigning?: (body: string) => string } = {},
): Promise<Response> {
  const now = app.clock.now();
  const signedBody = options.body ?? inboundWebhook(sample, now);
  const body = options.changedAfterSigning ? options.changedAfterSigning(signedBody) : signedBody;
  const headers = new Headers({ 'Content-Type': 'application/json', 'X-Lettermint-Event': 'message.inbound' });
  const signature = options.signature === undefined ? lettermintSignature(webhookSecret, signedBody, options.signedAt ?? now) : options.signature;
  if (signature !== null) headers.set('X-Lettermint-Signature', signature);
  return await app.app.request(`${app.settings.baseUrl}/email/inbound`, { method: 'POST', headers, body });
}

/** What the app's emails look like quoted below a reply. */
const quotedEt = ['Tere, Mari Maasikas!', '', 'Hele Handler kirjutas sinu pöördumise kohta:', '', 'Mis brauserit kasutad?', '', 'Ava oma pöördumine'];
const quotedEn = ['Hello Mari Maasikas,', '', 'Hele Handler wrote on your request:', '', 'Which browser do you use?', '', 'Open your request'];

const quoted = (lang: 'et' | 'en') => (lang === 'et' ? quotedEt : quotedEn);
const withMarks = (lines: string[]) => lines.map((line) => (line === '' ? '>' : `> ${line}`)).join('\n');

/**
 * A Gmail reply: the new text, the signature after "-- ", then the
 * attribution line, wrapped over two lines as Gmail wraps a long one, and
 * the quote with ">" marks.
 */
export function gmailReply(lang: 'et' | 'en', reply: string): string {
  const attribution =
    lang === 'et'
      ? 'E, 14. dets 2026 kell 10:05 Näidisühing <murekast@murekast.example.com>\nkirjutas:'
      : 'On Mon, 14 Dec 2026 at 10:05, Näidisühing <murekast@murekast.example.com>\nwrote:';
  return `${reply}\n\n-- \nMari Maasikas\nTartu ringkond\n\n${attribution}\n\n${withMarks(quoted(lang))}\n`;
}

/**
 * An Outlook reply: no ">" marks, a typed signature, then a line of
 * underscores and the earlier email's headers above it, in the app's language.
 */
export function outlookReply(lang: 'et' | 'en', reply: string): string {
  const headers =
    lang === 'et'
      ? 'Saatja: Näidisühing <murekast@murekast.example.com>\nSaadetud: esmaspäev, 14. detsember 2026 10:05\nAdressaat: Mari Maasikas <mari@example.com>\nTeema: Uus sõnum sinu pöördumise kohta [Kõrge]'
      : 'From: Näidisühing <murekast@murekast.example.com>\nSent: Monday, December 14, 2026 10:05 AM\nTo: Mari Maasikas <mari@example.com>\nSubject: New message on your request [Major]';
  return `${reply}\r\n\r\nGet Outlook for Android\r\n\r\n________________________________\r\n${headers.replace(/\n/g, '\r\n')}\r\n\r\n${quoted(lang).join('\r\n')}\r\n`;
}

/** An Apple Mail reply from an iPhone: the new text, "Sent from my iPhone", then the quote with its attribution inside it. */
export function appleMailReply(lang: 'et' | 'en', reply: string): string {
  const sent = lang === 'et' ? 'Saadetud minu iPhone’ist' : 'Sent from my iPhone';
  const attribution =
    lang === 'et'
      ? '14. dets 2026 kell 10:05, Näidisühing <murekast@murekast.example.com> kirjutas:'
      : 'On 14 Dec 2026, at 10:05, Näidisühing <murekast@murekast.example.com> wrote:';
  return `${reply}\n\n${sent}\n\n> ${attribution}\n>\n${withMarks(quoted(lang))}\n`;
}

/**
 * An Apple Mail reply from a Mac with a picture pasted into it: where the
 * picture sat, the plain text holds its file name in brackets on a line of
 * its own. Seen on the pilot on 14 December 2026. The picture itself
 * comes as an attachment of that name.
 */
export function appleMailReplyWithPastedImage(lang: 'et' | 'en', reply: string, filename: string): string {
  const attribution =
    lang === 'et'
      ? '14. dets 2026 kell 10:05, Näidisühing <murekast@murekast.example.com> kirjutas:'
      : 'On 14 Dec 2026, at 10:05, Näidisühing <murekast@murekast.example.com> wrote:';
  return `${reply}\n\n[${filename}]\n\n\n> ${attribution}\n>\n${withMarks(quoted(lang))}\n`;
}

/** An Outlook reply sent only as HTML: the new text, then Outlook's reply divider and the earlier email. */
export function outlookHtmlReply(reply: string): string {
  return (
    '<html><head><style>p { margin: 0 }</style></head><body>' +
    `<div dir="ltr">${reply.split('\n').map((line) => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`).join('')}</div>` +
    '<div id="appendonsend"></div><hr style="display:inline-block;width:98%">' +
    '<div id="divRplyFwdMsg" dir="ltr"><b>From:</b> Näidisühing &lt;murekast@murekast.example.com&gt;<br><b>Sent:</b> Monday, December 14, 2026 10:05 AM</div>' +
    `<div>${quotedEn.join('<br>')}</div></body></html>`
  );
}
