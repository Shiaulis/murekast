import type { Kysely } from 'kysely';

/**
 * Suspected spam, confirming by hand and the rate check.
 *
 * - `requests.suspected_spam`: the form's checks marked it as likely sent by
 *   a bot. Not a status: the request is Unconfirmed like any other.
 * - `requests.confirmed_by`: the operator who confirmed it by hand. Empty
 *   when it was confirmed by link or is still Unconfirmed.
 * - `form_submissions`: what the rate check needs and nothing more. One row
 *   per form sent, holding a SHA-256 of the internet address and when. It is
 *   not linked to the request, and rows older than an hour are removed every
 *   time the form is sent.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('requests')
    .addColumn('suspected_spam', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('confirmed_by', 'integer', (col) => col.references('accounts.id'))
    .execute();

  await db.schema
    .createTable('form_submissions')
    .addColumn('address_hash', 'text', (col) => col.notNull())
    .addColumn('sent_at', 'timestamptz', (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex('form_submissions_address_hash_sent_at')
    .on('form_submissions')
    .columns(['address_hash', 'sent_at'])
    .execute();
}
