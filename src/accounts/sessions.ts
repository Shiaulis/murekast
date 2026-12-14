import type { Clock } from '../clock.js';
import type { Db } from '../db/database.js';
import { toAccount, type Account } from './accounts.js';
import { hashToken, newToken } from './tokens.js';

/** A session lasts this long from sign-in, on the device that signed in. */
export const sessionLifetimeDays = 30;
export const sessionLifetimeSeconds = sessionLifetimeDays * 24 * 60 * 60;

/** Starts a session for an account. The token goes into the cookie; only its hash is stored. */
export async function startSession(
  db: Db,
  clock: Clock,
  accountId: number,
): Promise<{ token: string; expiresAt: Date }> {
  const now = clock.now();
  const token = newToken();
  const expiresAt = new Date(now.getTime() + sessionLifetimeSeconds * 1000);
  await db.deleteFrom('sessions').where('expires_at', '<=', now).execute();
  await db
    .insertInto('sessions')
    .values({ account_id: accountId, token_hash: hashToken(token), created_at: now, expires_at: expiresAt })
    .execute();
  return { token, expiresAt };
}

/** Who a session token belongs to: only while the session lasts and the account is active. */
export async function accountOfSession(db: Db, clock: Clock, token: string): Promise<Account | undefined> {
  const row = await db
    .selectFrom('sessions')
    .innerJoin('accounts', 'accounts.id', 'sessions.account_id')
    .selectAll('accounts')
    .where('sessions.token_hash', '=', hashToken(token))
    .where('sessions.expires_at', '>', clock.now())
    .where('accounts.active', '=', true)
    .executeTakeFirst();
  return row && toAccount(row);
}

/** Signs out one device. */
export async function endSession(db: Db, token: string): Promise<void> {
  await db.deleteFrom('sessions').where('token_hash', '=', hashToken(token)).execute();
}

/** Signs an account out on every device: for "sign out on all other devices" (which then keeps the current one) and deactivation. */
export async function endAllSessions(db: Db, accountId: number): Promise<void> {
  await db.deleteFrom('sessions').where('account_id', '=', accountId).execute();
}

/** Signs an account out on every device but the one holding this token. */
export async function endOtherSessions(db: Db, accountId: number, keepToken: string): Promise<void> {
  await db
    .deleteFrom('sessions')
    .where('account_id', '=', accountId)
    .where('token_hash', '!=', hashToken(keepToken))
    .execute();
}
