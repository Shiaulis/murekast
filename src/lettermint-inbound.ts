import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { IncomingAttachment, IncomingEmail } from './reply-by-email/incoming.js';

/**
 * Receiving email through Lettermint: everything about Lettermint's
 * inbound webhook is in this file, as everything about sending is in
 * `lettermint.ts`. Lettermint receives mail for the reply domain and posts
 * each email to the app as a signed `message.inbound` webhook
 * (https://lettermint.co/docs/platform/inbound-mail/process-inbound-email,
 * https://lettermint.co/docs/platform/webhooks/signing).
 *
 * The route must send attachments as Base64 (the route's Settings →
 * Attachments); with Signed URLs only a link comes, and such files are
 * dropped like any other that isn't an image.
 */

/** The header the signature comes in: `t=<unix seconds>,v1=<hex HMAC-SHA256>`. */
export const signatureHeader = 'X-Lettermint-Signature';

/** How far the signature's time may be from now, either way: Lettermint's own recommendation. */
const toleranceSeconds = 5 * 60;

/**
 * Whether a webhook is really from Lettermint, and recent: the HMAC-SHA256
 * of `<t>.<raw body>` with the webhook's secret, used as Lettermint shows
 * it (`whsec_...`), must match one `v1` of the header, and `t` must be
 * within five minutes of now, so a recorded webhook can't be sent again
 * later. Checked on the raw bytes, before anything is parsed.
 */
export function isSignedByLettermint(
  secret: string,
  header: string | undefined,
  rawBody: Uint8Array,
  now: Date,
): boolean {
  if (!header) return false;
  const parts = header.split(',').map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith('t='))?.slice(2);
  const signatures = parts.filter((part) => part.startsWith('v1=')).map((part) => part.slice(3));
  if (!timestamp || !/^[0-9]{1,12}$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > toleranceSeconds) return false;

  const expected = createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(`${timestamp}.`), rawBody]))
    .digest();
  return signatures.some((signature) => {
    if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
    return timingSafeEqual(Buffer.from(signature, 'hex'), expected);
  });
}

/** Signs a body the way Lettermint does. For tests, which post webhooks of their own. */
export function lettermintSignature(secret: string, rawBody: string, at: Date): string {
  const timestamp = Math.floor(at.getTime() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

/** An address as Lettermint sends it, `{ email, name, subaddress }`; a plain string is taken too. */
const address = z.union([
  z.object({ email: z.string(), name: z.string().nullish() }),
  z.string().transform((email) => ({ email, name: null })),
]);

/**
 * Only the fields the app uses, and only `data.message_id` and `data.from`
 * are required: anything else missing is taken as empty, so a field
 * Lettermint adds or leaves out doesn't lose an email.
 */
const inboundSchema = z.object({
  event: z.literal('message.inbound'),
  test: z.boolean().nullish(),
  data: z.object({
    message_id: z.string().min(1),
    recipient: z.string().nullish(),
    from: address,
    to: z.array(address).nullish(),
    cc: z.array(address).nullish(),
    subject: z.string().nullish(),
    body: z.object({ text: z.string().nullish(), html: z.string().nullish() }).nullish(),
    headers: z.array(z.object({ name: z.string(), value: z.string() })).nullish(),
    envelope: z.object({ mail_from: z.string().nullish() }).nullish(),
    is_spam: z.boolean().nullish(),
    // `{ result: "pass" | "fail" | ..., domain, policy }`. Only a "fail" is used; any other shape is taken as no result.
    authentication_results: z.object({ dmarc: z.unknown() }).partial().nullish(),
    attachments: z
      .array(
        z.object({
          filename: z.string().nullish(),
          content_type: z.string().nullish(),
          content: z.string().nullish(),
          content_id: z.string().nullish(),
        }),
      )
      .nullish(),
  }),
});

/**
 * Lettermint's docs name `authentication_results.dmarc` without showing its
 * values; read as failed only when it plainly says so, as a string or as
 * an object's `result` or `status`.
 */
function dmarcFailed(dmarc: unknown): boolean {
  const result =
    typeof dmarc === 'string' ? dmarc : typeof dmarc === 'object' && dmarc !== null ? ((dmarc as Record<string, unknown>).result ?? (dmarc as Record<string, unknown>).status) : undefined;
  return typeof result === 'string' && result.trim().toLowerCase() === 'fail';
}

/**
 * What a webhook is:
 * - `email`: a received email, ready for the app.
 * - `other`: another event (`inbound.rejected`, `webhook.test`), or the
 *   sample email the dashboard's "Send test event" sends (`"test": true`):
 *   answered and ignored.
 * - `unreadable`: not JSON, or a `message.inbound` the app can't read.
 *   Logged, without its content.
 */
export type LettermintWebhook =
  | { kind: 'email'; email: IncomingEmail }
  | { kind: 'other'; event: string }
  | { kind: 'unreadable'; problem: string };

export function readLettermintWebhook(rawBody: Uint8Array): LettermintWebhook {
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(rawBody).toString('utf8'));
  } catch {
    return { kind: 'unreadable', problem: 'not JSON' };
  }
  const event = typeof json === 'object' && json !== null && 'event' in json ? String(json.event) : '';
  if (event !== 'message.inbound') return { kind: 'other', event };

  const parsed = inboundSchema.safeParse(json);
  if (!parsed.success) {
    // Only where it went wrong, never the values: they are someone's email.
    return { kind: 'unreadable', problem: parsed.error.issues.map((issue) => issue.path.join('.')).join(', ') };
  }
  if (parsed.data.test) return { kind: 'other', event: 'message.inbound (test)' };
  const data = parsed.data.data;
  return {
    kind: 'email',
    email: {
      id: data.message_id,
      recipients: [...(data.recipient ? [data.recipient] : []), ...(data.to ?? []).map((to) => to.email), ...(data.cc ?? []).map((cc) => cc.email)],
      from: data.from.email.trim().toLowerCase(),
      subject: data.subject ?? '',
      text: data.body?.text ?? null,
      html: data.body?.html ?? null,
      headers: data.headers ?? [],
      ...(data.envelope && { envelopeFrom: data.envelope.mail_from ?? '' }),
      spam: data.is_spam ?? false,
      senderNotVerified: dmarcFailed(data.authentication_results?.dmarc),
      attachments: (data.attachments ?? []).map(
        (attachment): IncomingAttachment => ({
          filename: attachment.filename ?? '',
          contentType: attachment.content_type ?? '',
          inline: Boolean(attachment.content_id),
          ...(attachment.content != null && { content: new Uint8Array(Buffer.from(attachment.content, 'base64')) }),
        }),
      ),
    },
  };
}
