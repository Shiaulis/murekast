import { createHash } from 'node:crypto';
import type { AppDeps } from '../app.js';
import type { HeldBy } from './held.js';
import { sentTooFast } from './sent-too-fast.js';
import { trapField } from './spam-trap.js';

/**
 * The checks that mark a sent form as suspected spam, without any
 * third-party service. Nothing is dropped: a marked request is kept as
 * Unconfirmed, and only its confirmation email is skipped. Returns the
 * check that caught it, or undefined.
 *
 * 1. The hidden field (`spam-trap.tsx`) is filled in. People never see it;
 *    bots fill in every field.
 * 2. More than 5 forms within an hour from one internet address: the sixth
 *    and later are marked. Every form is counted, caught or not.
 * 3. The form was sent within 3 seconds of being opened (`sent-too-fast.tsx`).
 */
export async function suspectedSpam(
  deps: Pick<AppDeps, 'db' | 'clock'>,
  headers: Headers,
  body: Record<string, unknown>,
): Promise<HeldBy | undefined> {
  const trapFilled = typeof body[trapField] === 'string' && body[trapField].trim() !== '';
  const tooMany = await tooManyFromOneAddress(deps, clientAddress(headers));
  if (trapFilled) return 'hidden-field';
  if (tooMany) return 'many-from-address';
  if (await sentTooFast(deps, body)) return 'sent-too-fast';
  return undefined;
}

/** How many forms one address may send within an hour before the next is marked. */
const perHour = 5;
const hour = 60 * 60 * 1000;

/**
 * Railway's edge proxy puts the address the visitor connected from in
 * `X-Real-IP`. `X-Forwarded-For` is not used: a client can put anything in
 * it, and the proxy only adds to the end. Without the header (running
 * locally, or not behind Railway) there is no address to count, so the
 * check is skipped rather than putting everyone in one bucket.
 */
function clientAddress(headers: Headers): string | undefined {
  const address = headers.get('x-real-ip')?.trim();
  return address ? address : undefined;
}

/**
 * Counts this form against its address, and says whether it is one too
 * many. Only a SHA-256 of the address is stored, not linked to any request,
 * and every row older than an hour is removed here, so nothing about an
 * address is kept for longer than the check needs it.
 */
async function tooManyFromOneAddress(
  { db, clock }: Pick<AppDeps, 'db' | 'clock'>,
  address: string | undefined,
): Promise<boolean> {
  if (!address) return false;
  const now = clock.now();
  const hourAgo = new Date(now.getTime() - hour);
  const addressHash = createHash('sha256').update(address).digest('hex');

  await db.deleteFrom('form_submissions').where('sent_at', '<=', hourAgo).execute();
  const { count } = await db
    .selectFrom('form_submissions')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('address_hash', '=', addressHash)
    .executeTakeFirstOrThrow();
  await db.insertInto('form_submissions').values({ address_hash: addressHash, sent_at: now }).execute();
  return Number(count) >= perHour;
}

/** One row per form sent within the last hour: a hash of the address, and when. */
export interface FormSubmissionsTable {
  address_hash: string;
  sent_at: Date;
}

declare module '../db/database.js' {
  interface Database {
    form_submissions: FormSubmissionsTable;
  }
}

