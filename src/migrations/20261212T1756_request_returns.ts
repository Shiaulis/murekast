import type { Kysely } from 'kysely';

/**
 * Requests that came back to the triage list: one row each time a
 * request returns to New, unassigned. Either its handler sent it back, with
 * a note saying why, or the account holding it was deactivated. The triage
 * list marks a New request with its newest row; once the request is
 * assigned again the rows stay as history. Deleting a request deletes them.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('request_returns')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('request_id', 'bigint', (col) => col.notNull().references('requests.id').onDelete('cascade'))
    .addColumn('how', 'text', (col) => col.notNull())
    .addColumn('from_account', 'integer', (col) => col.notNull().references('accounts.id'))
    .addColumn('returned_at', 'timestamptz', (col) => col.notNull())
    .addColumn('note_id', 'bigint', (col) => col.references('request_notes.id').onDelete('cascade'))
    .execute();
  await db.schema.createIndex('request_returns_request_id').on('request_returns').column('request_id').execute();
}
