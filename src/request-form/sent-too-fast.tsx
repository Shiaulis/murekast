import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AppDeps } from '../app.js';

/**
 * The "sent too fast" guard: a form sent within 3 seconds of being
 * opened is suspected spam, since people take longer than that to fill it in
 * and bots don't.
 *
 * The page carries the time it was opened in a hidden field, signed with a
 * key only the app knows (HMAC-SHA256), so it needs no JavaScript and no
 * cookie, and a bot can't send an earlier time. A missing, altered or
 * future time counts as too fast: that is a form not opened from our page.
 * A signed time can be used again; holding back a bot that first opens the
 * form and waits is not the aim, and the other guards still apply to it.
 */
export const openedField = 'opened';

const minimumMs = 3000;

type Deps = Pick<AppDeps, 'db' | 'clock'>;

/** The hidden field with the time the form was opened. */
export function OpenedField(props: { stamp: string }) {
  return <input type="hidden" name={openedField} value={props.stamp} />;
}

/** A signed stamp of now, for a form being opened. */
export async function openedStamp({ db, clock }: Deps): Promise<string> {
  const at = clock.now().getTime();
  return `${at}.${sign(await signingKey(db), at)}`;
}

/**
 * The stamp for a form shown again with what needs fixing: the one it was
 * sent with when that is ours, so fixing a typo keeps the time it was first
 * opened; otherwise a new one.
 */
export async function stampToKeep(deps: Deps, body: Record<string, unknown>): Promise<string> {
  const posted = body[openedField];
  if (typeof posted === 'string' && (await openedAt(deps, posted)) !== undefined) return posted;
  return openedStamp(deps);
}

/** Whether the form was sent less than 3 seconds after it was opened, or not opened from our page. */
export async function sentTooFast(deps: Deps, body: Record<string, unknown>): Promise<boolean> {
  const posted = body[openedField];
  const at = typeof posted === 'string' ? await openedAt(deps, posted) : undefined;
  if (at === undefined) return true;
  return deps.clock.now().getTime() - at < minimumMs;
}

/** The time in a stamp, if the stamp is one the app signed. */
async function openedAt({ db }: Deps, stamp: string): Promise<number | undefined> {
  const parts = /^(\d{1,15})\.([A-Za-z0-9_-]{43})$/.exec(stamp);
  if (!parts) return undefined;
  const at = Number(parts[1]);
  const expected = Buffer.from(sign(await signingKey(db), at));
  const given = Buffer.from(parts[2]!);
  return timingSafeEqual(expected, given) ? at : undefined;
}

function sign(key: string, at: number): string {
  return createHmac('sha256', key).update(`request-form-opened:${at}`).digest('base64url');
}

/**
 * The signing key, made the first time it is needed and kept in the
 * database, so forms opened before a restart or a deploy still count.
 */
async function signingKey(db: Deps['db']): Promise<string> {
  const found = await db.selectFrom('form_signing_keys').select('key').where('id', '=', 1).executeTakeFirst();
  if (found) return found.key;
  await db
    .insertInto('form_signing_keys')
    .values({ id: 1, key: randomBytes(32).toString('hex') })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .execute();
  const made = await db.selectFrom('form_signing_keys').select('key').where('id', '=', 1).executeTakeFirstOrThrow();
  return made.key;
}

/** One row: the key that signs the time a form was opened. */
export interface FormSigningKeysTable {
  id: number;
  key: string;
}

declare module '../db/database.js' {
  interface Database {
    form_signing_keys: FormSigningKeysTable;
  }
}
