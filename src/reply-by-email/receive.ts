import { findAccount, type Account } from '../accounts/accounts.js';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/database.js';
import type { Language } from '../i18n.js';
import { maxImageBytes } from '../request-form/image-upload.js';
import { imageContentTypes, imageKindOf, type ImageKind } from '../request-images/kind.js';
import { assignedStatuses, findRequest } from '../requests/lifecycle.js';
import { messageMaxLength, writeRequesterMessageByEmail, writeStaffMessageByEmail, type SavedWithMessage } from '../requests/messages.js';
import type { RequestRow } from '../requests/tables.js';
import { machineSent } from './automatic.js';
import { cleanReply, htmlToText, withoutFilePlaceholders } from './clean-up.js';
import type { IncomingAttachment, IncomingEmail } from './incoming.js';
import { findReplyAddress, tokenIn } from './reply-address.js';
import type { UnpostedReason } from './tables.js';
import './tables.js';
import { text } from './text.js';

/**
 * A received email becomes a message on its request, or is kept
 * unposted for the operator with the reason, or, when a machine sent it,
 * only logged. The rules:
 *
 * - The request is found by the token in the reply address it was sent
 *   to, never by its subject or headers.
 * - Only the person the address was made for may write through it, from
 *   their own address: the request's requester (the address the request
 *   was confirmed with), or the staff account a "requester wrote" email
 *   went to, while it still answers the request: the handler holding it,
 *   or an operator while it is New. Nobody else's reply reaches the
 *   requester. An email whose sender's domain disowns it (DMARC) is not
 *   taken from anyone.
 * - At most `repliesPerHour` emails per request in any hour; the rest are
 *   kept unposted, and nothing is sent about them, so a loop between two
 *   auto-responders stops at the app.
 * - The quoted earlier conversation and the signature are removed, and so
 *   is the line a mail app left where a file sat, when the app's own line
 *   names that file. The original plain text is kept beside the message
 *   for staff.
 * - From the requester, images, up to `maxImagesPerReply`, each checked
 *   and limited like the form's, are kept with the message for staff;
 *   other files are dropped, and a line on the message says so. From
 *   staff no file is kept, since the requester's page shows none: each
 *   attached one is named on the message as not sent, and images shown
 *   inside the email (a signature's logo) are left out without a word.
 *
 * Nothing about an unposted email reaches the conversation, and nobody is
 * emailed about it.
 */

/** How many emails one request takes within an hour. */
export const repliesPerHour = 5;

/** How many images one email may bring. */
export const maxImagesPerReply = 5;

/** The longest original text kept, in characters: a whole long thread is not needed to see what went wrong. */
const originalMaxLength = 100_000;

export type Received =
  | { outcome: 'posted' }
  | { outcome: 'unposted'; why: UnpostedReason }
  | { outcome: 'ignored'; why: string }
  | { outcome: 'already received' };

export async function receiveEmail(deps: AppDeps, email: IncomingEmail): Promise<Received> {
  const domain = deps.settings.replyByEmail?.domain;
  if (!domain) throw new Error('Replying by email is off');

  const ignored = (why: string): Received => {
    console.log(`Email ignored: ${why}`);
    return { outcome: 'ignored', why };
  };
  const machine = machineSent(email);
  if (machine) return ignored(machine);
  if (await alreadyReceived(deps.db, email.id)) return { outcome: 'already received' };

  const original = originalText(email);
  const unposted = async (why: UnpostedReason, request?: Pick<RequestRow, 'id'>): Promise<Received> => {
    await keepUnposted(deps, email, original, why, request);
    console.log(`Email not posted: ${why}${request ? `, request ${request.id}` : ''}`);
    return { outcome: 'unposted', why };
  };

  const token = email.recipients.map((recipient) => tokenIn(recipient, domain)).find((each) => each !== undefined);
  const address = token === undefined ? undefined : await findReplyAddress(deps.db, token);
  const request = address && (await findRequest(deps.db, address.requestId));
  const staff = address?.accountId == null ? undefined : await findAccount(deps.db, address.accountId);
  const expectedFrom = !address ? undefined : address.accountId === null ? request?.requester_email : staff?.email;
  const rightSender = expectedFrom !== undefined && email.from === expectedFrom.trim().toLowerCase();

  // Spam from a stranger is only logged; marked as spam but from the right person, it waits for the operator.
  if (email.spam && !(request && rightSender)) return ignored('marked as spam');
  if (!address || !request || request.status === 'unconfirmed') return unposted('unknown address');
  if (!rightSender) return unposted('unknown sender', request);
  if (email.senderNotVerified) return unposted('not verified', request);
  if (email.spam) return unposted('spam', request);
  if (staff && !answersByEmail(staff, request)) return unposted('not allowed', request);
  if ((await emailsWithinAnHour(deps, request)) >= repliesPerHour) return unposted('too many', request);

  const files = staff ? namesOnly(email.attachments) : await sortAttachments(email.attachments);
  // A file the lines below name is not named a second time by the mail app's own placeholder.
  const cleaned = withoutFilePlaceholders(cleanReply(original), [...files.images.map((image) => image.name), ...files.dropped]);
  const body = [cleaned, ...attachmentLines(request.language, files, staff ? 'staff' : 'requester')].filter((part) => part !== '').join('\n\n');
  if (cleaned === '' && files.images.length === 0 && files.dropped.length === 0) return unposted('empty', request);
  if (body.length > messageMaxLength) return unposted('too long', request);

  const savedWith: SavedWithMessage = async (trx, messageId) => {
    await trx
      .insertInto('received_emails')
      .values({ ...receivedRow(deps, email, original, 'posted', request), message_id: messageId })
      .execute();
    for (const image of files.images) {
      await trx
        .insertInto('message_images')
        .values({ message_id: messageId, content_type: imageContentTypes[image.kind], size: image.bytes.byteLength, data: image.bytes })
        .execute();
    }
  };
  if (staff) {
    const written = await writeStaffMessageByEmail(deps, staff, request.id, body, savedWith);
    if (!written.written) return unposted(written.why === 'empty' || written.why === 'too long' ? written.why : 'not allowed', request);
  } else {
    const written = await writeRequesterMessageByEmail(deps, request.id, body, savedWith);
    if (!written.written) return unposted(written.why === 'no request' ? 'unknown address' : written.why, request);
  }
  console.log(`Email posted as a message on request ${request.id}`);
  return { outcome: 'posted' };
}

/**
 * Whether a staff account still answers the request by email: the active
 * handler holding it, or an active operator while it is New. The same
 * people a "requester wrote" email goes to, so a reply to an old one
 * after the request changed hands is not posted.
 */
function answersByEmail(account: Account, request: RequestRow): boolean {
  if (!account.active) return false;
  if (account.role === 'operator' && request.status === 'new') return true;
  return request.handler_id === account.id && (assignedStatuses as readonly string[]).includes(request.status);
}

/** For a staff reply: no file is kept; each attached one is named, inline ones are left out. */
function namesOnly(attachments: IncomingAttachment[]): SortedFiles {
  return {
    images: [],
    dropped: attachments.filter((attachment) => !attachment.inline).map((attachment) => attachment.filename.trim() || nameFor(attachment.contentType)),
  };
}

async function alreadyReceived(db: Db, inboundId: string): Promise<boolean> {
  return (await db.selectFrom('received_emails').select('id').where('inbound_id', '=', inboundId).executeTakeFirst()) !== undefined;
}

/** The plain text as it came, or the HTML made into text when there was none. */
function originalText(email: IncomingEmail): string {
  // Some mail apps send an empty text part beside the HTML.
  const plain = email.text?.trim() ? email.text : htmlToText(email.html ?? '');
  return plain.replace(/\r\n?/g, '\n').slice(0, originalMaxLength);
}

function receivedRow(
  deps: Pick<AppDeps, 'clock'>,
  email: IncomingEmail,
  original: string,
  outcome: 'posted' | UnpostedReason,
  request?: Pick<RequestRow, 'id'>,
) {
  return {
    inbound_id: email.id,
    request_id: request?.id ?? null,
    message_id: null,
    from_address: email.from.slice(0, 320),
    subject: email.subject.slice(0, 500),
    original_text: original,
    outcome,
    received_at: deps.clock.now(),
  };
}

async function keepUnposted(
  deps: AppDeps,
  email: IncomingEmail,
  original: string,
  why: UnpostedReason,
  request?: Pick<RequestRow, 'id'>,
): Promise<void> {
  await deps.db
    .insertInto('received_emails')
    .values(receivedRow(deps, email, original, why, request))
    .onConflict((conflict) => conflict.column('inbound_id').doNothing())
    .execute();
}

/** Every email received for the request within the last hour, posted or not. */
async function emailsWithinAnHour(deps: Pick<AppDeps, 'db' | 'clock'>, request: Pick<RequestRow, 'id'>): Promise<number> {
  const since = new Date(deps.clock.now().getTime() - 60 * 60 * 1000);
  const { count } = await deps.db
    .selectFrom('received_emails')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('request_id', '=', request.id)
    .where('received_at', '>', since)
    .executeTakeFirstOrThrow();
  return Number(count);
}

interface SortedFiles {
  images: { kind: ImageKind; bytes: Uint8Array; name: string }[];
  /** The names of the files that were not kept. */
  dropped: string[];
}

/** Which attachments are kept, as images, and which are dropped. */
async function sortAttachments(attachments: IncomingAttachment[]): Promise<SortedFiles> {
  const sorted: SortedFiles = { images: [], dropped: [] };
  for (const attachment of attachments) {
    const name = attachment.filename.trim() || nameFor(attachment.contentType);
    const kind = await imageKind(attachment, name);
    if (kind && sorted.images.length < maxImagesPerReply) sorted.images.push({ kind, bytes: attachment.content!, name });
    else sorted.dropped.push(name);
  }
  return sorted;
}

/** The kind of image an attachment is, checked as the form checks its image, or undefined. */
async function imageKind(attachment: IncomingAttachment, name: string): Promise<ImageKind | undefined> {
  const bytes = attachment.content;
  if (!bytes || bytes.byteLength === 0 || bytes.byteLength > maxImageBytes) return undefined;
  return imageKindOf(new File([bytes], name, { type: attachment.contentType }));
}

/** A name for a file sent without one, so an image pasted into an email still passes the form's check. */
function nameFor(contentType: string): string {
  const type = contentType.split(';')[0]!.trim().toLowerCase();
  if (type === 'image/png') return 'image.png';
  if (type === 'image/jpeg') return 'image.jpg';
  if (type === 'image/heic' || type === 'image/heif') return 'image.heic';
  return 'file';
}

/** The lines added to the message about its files, in the request's language. */
function attachmentLines(language: Language, files: SortedFiles, from: 'requester' | 'staff'): string[] {
  const t = text[language];
  const lines: string[] = [];
  if (files.images.length > 0) lines.push(t.imagesKept(files.images.map((image) => image.name)));
  if (files.dropped.length > 0) lines.push(from === 'staff' ? t.staffFilesDropped(files.dropped) : t.filesDropped(files.dropped));
  return lines;
}
