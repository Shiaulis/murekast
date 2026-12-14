import { randomBytes } from 'node:crypto';
import type { Account } from '../accounts/accounts.js';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/database.js';
import type { ReplyTo } from '../email.js';
import type { RequestRow } from '../requests/tables.js';
import './tables.js';

/**
 * Reply addresses: `reply+<token>@<reply domain>`, one per request
 * and reader, made the first time an email that may be answered by email
 * goes to them. The token can't be guessed (128 random bits), so an
 * address can't be made up for someone else's request; and a reply is
 * taken only from the address the token was made for.
 */

/** Who an email goes to: the requester, or a staff account. */
export type Reader = 'requester' | Pick<Account, 'id'>;

/**
 * The reply address and thread for an email to this reader about this
 * request, made now if it doesn't exist yet. Undefined while replying by
 * email is off: the email then keeps the operator address as Reply-To.
 */
export async function replyToFor(
  { db, settings, clock }: Pick<AppDeps, 'db' | 'settings' | 'clock'>,
  request: Pick<RequestRow, 'id'>,
  reader: Reader,
): Promise<ReplyTo | undefined> {
  if (!settings.replyByEmail) return undefined;
  const accountId = reader === 'requester' ? null : reader.id;
  await db
    .insertInto('reply_addresses')
    .values({ token: randomBytes(16).toString('hex'), request_id: request.id, account_id: accountId, created_at: clock.now() })
    // One per request and reader: if another email made it first, that one is used.
    .onConflict((conflict) => conflict.doNothing())
    .execute();
  const { token } = await db
    .selectFrom('reply_addresses')
    .select('token')
    .where('request_id', '=', request.id)
    .where('account_id', accountId === null ? 'is' : '=', accountId)
    .executeTakeFirstOrThrow();
  const domain = settings.replyByEmail.domain;
  return { address: `reply+${token}@${domain}`, thread: `<${token}@${domain}>` } as ReplyTo;
}

/** The token in a reply address on this domain, or undefined when the address is not one. */
export function tokenIn(address: string, domain: string): string | undefined {
  const match = /^reply\+([0-9a-f]{32})@(.+)$/.exec(address.trim().toLowerCase());
  return match && match[2] === domain ? match[1] : undefined;
}

/** The request and reader a token was made for, or undefined when there is none (never made, or its request deleted). */
export async function findReplyAddress(
  db: Db,
  token: string,
): Promise<{ requestId: string; accountId: number | null } | undefined> {
  const row = await db.selectFrom('reply_addresses').select(['request_id', 'account_id']).where('token', '=', token).executeTakeFirst();
  return row && { requestId: row.request_id, accountId: row.account_id };
}
