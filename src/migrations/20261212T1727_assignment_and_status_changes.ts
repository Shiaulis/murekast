import type { Kysely } from 'kysely';

/**
 * Assigning a request: the handler who holds it, when it was assigned,
 * and one row for each status change.
 *
 * `request_status_changes` is the history the status picker adds to: one row each time a
 * request's status changes, with the new status, the time and the account
 * that did it (empty when nobody signed in did, for example a requester's
 * message reopening a request). Assigning writes the first row, `todo`. The
 * times a request was sent and confirmed stay in their own columns on
 * `requests`. Deleting a request deletes its rows.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('requests')
    .addColumn('handler_id', 'integer', (col) => col.references('accounts.id'))
    .addColumn('assigned_at', 'timestamptz')
    .execute();
  await db.schema.createIndex('requests_handler_id').on('requests').column('handler_id').execute();

  await db.schema
    .createTable('request_status_changes')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('request_id', 'bigint', (col) => col.notNull().references('requests.id').onDelete('cascade'))
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('changed_at', 'timestamptz', (col) => col.notNull())
    .addColumn('changed_by', 'integer', (col) => col.references('accounts.id'))
    .execute();
  await db.schema
    .createIndex('request_status_changes_request_id')
    .on('request_status_changes')
    .column('request_id')
    .execute();
}
