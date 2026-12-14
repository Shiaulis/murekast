import { sql, type Kysely } from 'kysely';

/**
 * The stronger spam guards on the request form.
 *
 * - `requests.held_by`: the guard that held back the request's confirmation
 *   email (`HeldBy` in `src/request-form/held.ts`). Empty when the email was
 *   sent, and on suspected spam from before this ticket, whose check was not
 *   recorded.
 * - `requests.confirmation_sent_at`: when its "Confirm your request" email
 *   was sent. Empty when none was. Every request that was not suspected spam
 *   got one when it was sent, so those are filled in from `sent_at`: their
 *   addresses count as waiting for a confirmation, and today's count toward
 *   the daily cap.
 * - `form_signing_keys`: the one key that signs the time a form was opened.
 *   Made by the app the first time it is needed, not here, since tests empty
 *   every table.
 * - `confirmation_email_days`: per day in Tallinn, how many confirmation
 *   emails were sent, for the daily cap, and when the operators were warned
 *   that it was reached, so they are warned once. Kept apart from the
 *   requests, so deleting spam doesn't give the day its emails back. Filled
 *   in from the requests that got one.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('requests')
    .addColumn('held_by', 'text')
    .addColumn('confirmation_sent_at', 'timestamptz')
    .execute();
  await db
    .updateTable('requests')
    .set({ confirmation_sent_at: sql`sent_at` })
    .where('suspected_spam', '=', false)
    .execute();
  await db.schema
    .createIndex('requests_unconfirmed_email')
    .on('requests')
    .expression(sql`lower(requester_email)`)
    .where(sql.ref('status'), '=', 'unconfirmed')
    .execute();

  await db.schema
    .createTable('form_signing_keys')
    .addColumn('id', 'integer', (col) => col.primaryKey().check(sql`id = 1`))
    .addColumn('key', 'text', (col) => col.notNull())
    .execute();

  await db.schema
    .createTable('confirmation_email_days')
    .addColumn('day', 'date', (col) => col.primaryKey())
    .addColumn('sent', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('warned_at', 'timestamptz')
    .execute();
  await sql`
    insert into confirmation_email_days (day, sent)
    select (confirmation_sent_at at time zone 'Europe/Tallinn')::date, count(*)
    from requests
    where confirmation_sent_at is not null
    group by 1
  `.execute(db);
}
