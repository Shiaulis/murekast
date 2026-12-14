import type { Generated } from 'kysely';
import { findAccount, type Account } from '../accounts/accounts.js';
import '../accounts/tables.js';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/database.js';
import { sendRequesterMessageEmails } from '../messages/requester-message-email.js';
import { sendStaffMessageEmail } from '../messages/staff-message-email.js';
import { isPageSecret, mayOpenRequest } from './lifecycle.js';
import type { RequestRow } from './tables.js';
import './tables.js';
import { unassignFromDeactivatedAccount } from './unassign.js';
import { handlerIsGone, moveStatus } from './work.js';

/**
 * Part of the request lifecycle: messages, what the requester and whoever
 * holds the request write to each other. Both see them. Every rule about
 * who may write one, how it is signed, who is emailed and when a requester
 * message brings a request back to To do is here; the pages only call in
 * and show the answer.
 */
export interface RequestMessagesTable {
  id: Generated<string>;
  request_id: string;
  /** The account that wrote it. Empty when the requester did. */
  author_id: number | null;
  /**
   * The account whose display name the requester sees under a staff
   * message: whoever held the request when it was written. Kept on the
   * message, so it stays the same when the request later changes hands.
   */
  signed_by: number | null;
  body: string;
  written_at: Date;
}

declare module '../db/database.js' {
  interface Database {
    request_messages: RequestMessagesTable;
  }
}

/** The longest message, in characters. The same as a note. */
export const messageMaxLength = 5000;

/** One message as the pages show it. */
export interface Message {
  id: string;
  body: string;
  writtenAt: Date;
  /**
   * Who wrote it. For staff, `author` is the display name of the account
   * that typed it, which only staff see, and `signedAs` the name the
   * requester sees.
   */
  from: { who: 'requester' } | { who: 'staff'; author: string; signedAs: string };
}

type Who = Pick<Account, 'id' | 'role' | 'active'>;

/**
 * Whether an account may write a message to the requester: the handler
 * holding the request, or any operator on any confirmed request, New
 * included. Nobody on an Unconfirmed one: the requester has not proved the
 * address is theirs, so no email may go to it.
 */
export function mayWriteMessage(account: Who, request: Pick<RequestRow, 'status' | 'handler_id'>): boolean {
  return request.status !== 'unconfirmed' && mayOpenRequest(account, request);
}

/**
 * The account whose display name signs a staff message written now:
 * whoever holds the request. That is the handler once it is assigned, and
 * the operator who writes while it is New.
 */
export function signerOf(writer: Pick<Account, 'id'>, request: Pick<RequestRow, 'handler_id'>): number {
  return request.handler_id ?? writer.id;
}

/**
 * A message as typed, checked: trimmed, and `empty` when nothing but spaces
 * was typed, `too long` past `messageMaxLength`.
 */
export function checkMessage(typed: string): { ok: true; body: string } | { ok: false; why: 'empty' | 'too long' } {
  const body = typed.trim();
  if (body === '') return { ok: false, why: 'empty' };
  if (body.length > messageMaxLength) return { ok: false, why: 'too long' };
  return { ok: true, body };
}

/** A request's messages, oldest first. */
export async function messagesOf(db: Db, requestId: string): Promise<Message[]> {
  const rows = await db
    .selectFrom('request_messages')
    .leftJoin('accounts as author', 'author.id', 'request_messages.author_id')
    .leftJoin('accounts as signer', 'signer.id', 'request_messages.signed_by')
    .select([
      'request_messages.id',
      'request_messages.body',
      'request_messages.written_at',
      'author.display_name as author_name',
      'signer.display_name as signer_name',
    ])
    .where('request_messages.request_id', '=', requestId)
    .orderBy('request_messages.written_at')
    .orderBy('request_messages.id')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    writtenAt: row.written_at,
    from:
      row.author_name === null || row.signer_name === null
        ? { who: 'requester' }
        : { who: 'staff', author: row.author_name, signedAs: row.signer_name },
  }));
}

/**
 * The value a message form carries in its hidden `after` field: the id of
 * the newest message when the form was shown, `0` when there was none. A
 * form sent twice (a double click, a reload) carries the same value both
 * times, which is how the second is recognised: see `alreadyWritten`.
 */
export function newestMessageId(messages: Pick<Message, 'id'>[]): string {
  return messages.reduce((newest, each) => (BigInt(each.id) > BigInt(newest) ? each.id : newest), '0');
}

/**
 * Why a staff message was not written:
 * - `no request`: there is no such request, or the account may not open it.
 * - `unconfirmed`: the requester has not confirmed it, so nothing is sent to them.
 * - `empty`, `too long`: the text.
 */
export type StaffMessageRefusal = 'no request' | 'unconfirmed' | 'empty' | 'too long';

/**
 * The handler holding the request, or any operator, writes a message to
 * the requester. It is signed with the display name of whoever holds the
 * request, and the requester gets an email with it at their confirmed
 * address. The request's status does not change. The same form sent twice
 * writes one message and sends one email.
 */
export async function writeStaffMessage(
  deps: AppDeps,
  by: Who,
  requestId: string,
  typed: { message: string; after: string },
): Promise<{ written: true } | { written: false; why: StaffMessageRefusal }> {
  if (!isRequestId(requestId)) return { written: false, why: 'no request' };
  const at = deps.clock.now();

  const result = await deps.db.transaction().execute(async (trx) => {
    const request = await trx.selectFrom('requests').selectAll().where('id', '=', requestId).forUpdate().executeTakeFirst();
    if (!request || !mayOpenRequest(by, request)) return { written: false, why: 'no request' } as const;
    if (!mayWriteMessage(by, request)) return { written: false, why: 'unconfirmed' } as const;
    const message = checkMessage(typed.message);
    if (!message.ok) return { written: false, why: message.why } as const;
    if (await alreadyWritten(trx, { requestId, authorId: by.id, body: message.body, after: typed.after })) {
      return { written: true, again: true } as const;
    }

    const { signedAs } = await insertStaffMessage(trx, by, request, message.body, at);
    return { written: true, again: false, request, body: message.body, signedAs } as const;
  });

  if (!result.written) return result;
  if (!result.again) await sendStaffMessageEmail(deps, result.request, { body: result.body, signedAs: result.signedAs });
  return { written: true };
}

/**
 * A handler's or an operator's reply by email to the "requester wrote"
 * email, already checked by `src/reply-by-email/`, becomes a message to
 * the requester: signed and emailed as for `writeStaffMessage`, and only
 * if the account may write one on the request now.
 */
export async function writeStaffMessageByEmail(
  deps: AppDeps,
  by: Who,
  requestId: string,
  body: string,
  savedWith: SavedWithMessage,
): Promise<{ written: true } | { written: false; why: StaffMessageRefusal }> {
  const at = deps.clock.now();
  const result = await deps.db.transaction().execute(async (trx) => {
    const request = await trx.selectFrom('requests').selectAll().where('id', '=', requestId).forUpdate().executeTakeFirst();
    if (!request || !mayOpenRequest(by, request)) return { written: false, why: 'no request' } as const;
    if (!mayWriteMessage(by, request)) return { written: false, why: 'unconfirmed' } as const;
    const message = checkMessage(body);
    if (!message.ok) return { written: false, why: message.why } as const;
    const { messageId, signedAs } = await insertStaffMessage(trx, by, request, message.body, at);
    await savedWith(trx, messageId);
    return { written: true, request, body: message.body, signedAs } as const;
  });

  if (!result.written) return result;
  await sendStaffMessageEmail(deps, result.request, { body: result.body, signedAs: result.signedAs });
  return { written: true };
}

/** Saves a staff message on a locked request, signed by whoever holds it (`signerOf`). */
async function insertStaffMessage(
  trx: Db,
  by: Who,
  request: RequestRow,
  body: string,
  at: Date,
): Promise<{ messageId: string; signedAs: string }> {
  const signedBy = signerOf(by, request);
  const { id } = await trx
    .insertInto('request_messages')
    .values({ request_id: request.id, author_id: by.id, signed_by: signedBy, body, written_at: at })
    .returning('id')
    .executeTakeFirstOrThrow();
  const signer = await findAccount(trx, signedBy);
  return { messageId: id, signedAs: signer?.displayName ?? '' };
}

/** Why a requester's message was not written. `no request` also covers an Unconfirmed one. */
export type RequesterMessageRefusal = 'no request' | 'empty' | 'too long';

/**
 * The requester writes a message on their request page, known by its
 * secret. Only on a confirmed request: an Unconfirmed one is refused like a
 * secret that doesn't exist, and is not confirmed by this. The assigned
 * handler gets an email; while the request is New, or if its handler's
 * account has been deactivated, every active operator does instead. On a
 * Waiting or Done request it moves the request back to To do for the same
 * handler, recorded with its time (see `reopen` for a handler who is
 * gone); on any other status nothing changes.
 * The requester gets no email from this. The same form sent twice writes
 * one message and sends one email.
 */
export async function writeRequesterMessage(
  deps: AppDeps,
  pageSecret: string,
  typed: { message: string; after: string },
): Promise<{ written: true } | { written: false; why: 'no request' } | { written: false; why: 'empty' | 'too long'; request: RequestRow }> {
  if (!isPageSecret(pageSecret)) return { written: false, why: 'no request' };
  const at = deps.clock.now();

  const result = await deps.db.transaction().execute(async (trx) => {
    const request = await trx.selectFrom('requests').selectAll().where('page_secret', '=', pageSecret).forUpdate().executeTakeFirst();
    if (!request || request.status === 'unconfirmed') return { written: false, why: 'no request' } as const;
    const message = checkMessage(typed.message);
    if (!message.ok) return { written: false, why: message.why, request } as const;
    if (await alreadyWritten(trx, { requestId: request.id, authorId: null, body: message.body, after: typed.after })) {
      return { written: true, again: true } as const;
    }

    const { request: now, reopened } = await insertRequesterMessage(trx, request, message.body, at);
    return { written: true, again: false, request: now, body: message.body, reopened } as const;
  });

  if (!result.written) return result;
  if (!result.again) await sendRequesterMessageEmails(deps, result.request, { body: result.body, reopened: result.reopened });
  return { written: true };
}

/**
 * What comes with a message written by email: its original email
 * and images, saved by `src/reply-by-email/` in the same transaction as
 * the message, so a message is never saved without them, nor they without it.
 */
export type SavedWithMessage = (trx: Db, messageId: string) => Promise<void>;

/**
 * The requester's reply by email to a confirmed request, already checked
 * by `src/reply-by-email/`, becomes a message: everything else is as for
 * `writeRequesterMessage` (who is emailed, Waiting or Done back to To do).
 * A reply is never taken for the same form sent twice: the webhook's own
 * id guards against that.
 */
export async function writeRequesterMessageByEmail(
  deps: AppDeps,
  requestId: string,
  body: string,
  savedWith: SavedWithMessage,
): Promise<{ written: true } | { written: false; why: 'no request' | 'empty' | 'too long' }> {
  const at = deps.clock.now();
  const result = await deps.db.transaction().execute(async (trx) => {
    const request = await trx.selectFrom('requests').selectAll().where('id', '=', requestId).forUpdate().executeTakeFirst();
    if (!request || request.status === 'unconfirmed') return { written: false, why: 'no request' } as const;
    const message = checkMessage(body);
    if (!message.ok) return { written: false, why: message.why } as const;
    const { messageId, request: now, reopened } = await insertRequesterMessage(trx, request, message.body, at);
    await savedWith(trx, messageId);
    return { written: true, request: now, body: message.body, reopened } as const;
  });

  if (!result.written) return result;
  await sendRequesterMessageEmails(deps, result.request, { body: result.body, reopened: result.reopened });
  return { written: true };
}

/** Saves a requester's message on a locked request and brings a Waiting or Done one back (`reopen`). */
async function insertRequesterMessage(
  trx: Db,
  request: RequestRow,
  body: string,
  at: Date,
): Promise<{ messageId: string; request: RequestRow; reopened: boolean }> {
  const { id } = await trx
    .insertInto('request_messages')
    .values({ request_id: request.id, author_id: null, signed_by: null, body, written_at: at })
    .returning('id')
    .executeTakeFirstOrThrow();
  const reopened = request.status === 'waiting' || request.status === 'done';
  const now = reopened ? await reopen(trx, request, at) : request;
  return { messageId: id, request: now, reopened };
}

/**
 * A requester's message brings a Waiting or Done request back: to To do
 * for the same handler. If that handler's account has been deactivated
 * (a deactivation leaves Done requests with it), the request goes back to
 * the triage list instead, New, marked as unassigned from
 * that account, so an operator can assign it again. Either way the change
 * is recorded with its time and nobody as who did it.
 */
async function reopen(trx: Db, request: RequestRow, at: Date): Promise<RequestRow> {
  if (!(await handlerIsGone(trx, request))) return moveStatus(trx, { requestId: request.id, status: 'todo', at, by: null });
  return unassignFromDeactivatedAccount(trx, { requestId: request.id, accountId: request.handler_id!, at, by: null });
}

/**
 * Whether this form was already sent: the same author wrote the same text
 * on the request after the form was shown. Call it with the request locked.
 * A form with no usable `after` (posted by hand) is never taken for one
 * sent twice.
 */
async function alreadyWritten(
  trx: Db,
  sent: { requestId: string; authorId: number | null; body: string; after: string },
): Promise<boolean> {
  if (!/^(0|[1-9][0-9]{0,17})$/.test(sent.after)) return false;
  const same = await trx
    .selectFrom('request_messages')
    .select('id')
    .where('request_id', '=', sent.requestId)
    .where('id', '>', sent.after)
    .where('body', '=', sent.body)
    .where('author_id', sent.authorId === null ? 'is' : '=', sent.authorId)
    .executeTakeFirst();
  return same !== undefined;
}

/** The same shape `findRequest` accepts: anything else can't be a request. */
function isRequestId(id: string): boolean {
  return /^[1-9][0-9]{0,17}$/.test(id);
}
