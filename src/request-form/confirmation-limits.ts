import { sql, type Generated } from 'kysely';
import type { AppDeps } from '../app.js';
import type { HeldBy } from './held.js';

/**
 * The two limits on "Confirm your request" emails, checked after the
 * suspected-spam checks. They protect the email plan (300 a month) and the
 * sending domain's reputation. Returns the limit that holds this request's
 * email back, or undefined when the email may be sent.
 *
 * 1. The daily cap: once `settings.confirmationEmailsPerDay` confirmation
 *    emails have been sent today, in Tallinn, no more are sent until
 *    midnight. Sent emails are counted per day, apart from the requests, so
 *    deleting a request doesn't give the day an email back. Checked first, so while it holds, every requester sees the
 *    same page whatever their address.
 * 2. One pending confirmation per address: while an Unconfirmed request
 *    from the same address (in any case) has had its confirmation email, a
 *    further one gets none. The requester is sent the usual page, which
 *    says so without revealing whether the address is known.
 *
 * Two forms sent at the same moment can both pass; for a pilot that is
 * an email too many at worst, not a lost request.
 */
export async function confirmationLimit(
  { db, clock, settings }: Pick<AppDeps, 'db' | 'clock' | 'settings'>,
  email: string,
): Promise<HeldBy | undefined> {
  const today = await db
    .selectFrom('confirmation_email_days')
    .select('sent')
    .where('day', '=', tallinnDay(clock.now()))
    .executeTakeFirst();
  if ((today?.sent ?? 0) >= settings.confirmationEmailsPerDay) return 'daily-cap';

  const pending = await db
    .selectFrom('requests')
    .select('id')
    .where('status', '=', 'unconfirmed')
    .where('confirmation_sent_at', 'is not', null)
    .where(sql`lower(requester_email)`, '=', email.toLowerCase())
    .executeTakeFirst();
  if (pending) return 'pending-confirmation';
  return undefined;
}

/** Counts a confirmation email just sent against today's cap. */
export async function countConfirmationEmail({ db, clock }: Pick<AppDeps, 'db' | 'clock'>): Promise<void> {
  await db
    .insertInto('confirmation_email_days')
    .values({ day: tallinnDay(clock.now()), sent: 1 })
    .onConflict((conflict) => conflict.column('day').doUpdateSet({ sent: sql`confirmation_email_days.sent + 1` }))
    .execute();
}

/**
 * Notes that the operators are being warned about the cap today. True only
 * the first time on a day, so they get one warning however many requests
 * the cap holds.
 */
export async function firstCapWarningToday({ db, clock }: Pick<AppDeps, 'db' | 'clock'>): Promise<boolean> {
  const now = clock.now();
  const warned = await db
    .insertInto('confirmation_email_days')
    .values({ day: tallinnDay(now), warned_at: now })
    .onConflict((conflict) =>
      conflict
        .column('day')
        .doUpdateSet({ warned_at: now })
        .where('confirmation_email_days.warned_at', 'is', null),
    )
    .returning('day')
    .executeTakeFirst();
  return warned !== undefined;
}

/** The date in Estonia, for example `2026-12-14`: a day of the cap runs from midnight to midnight there. */
function tallinnDay(moment: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
}

/** One row per day in Tallinn: confirmation emails sent, and when the operators were warned of the cap. */
export interface ConfirmationEmailDaysTable {
  day: string;
  sent: Generated<number>;
  warned_at: Date | null;
}

declare module '../db/database.js' {
  interface Database {
    confirmation_email_days: ConfirmationEmailDaysTable;
  }
}
