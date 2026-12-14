import type { Kysely } from 'kysely';

/**
 * The requests table, with only what the request form needs: what the requester sent, the
 * status, the language it was sent in and the request page secret. Later
 * tickets add their own columns (confirmation, suspected spam, assignment,
 * image) in their own migrations. `status` is plain text, not limited to a
 * list, so new statuses need no change here.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('requests')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('requester_name', 'text', (col) => col.notNull())
    .addColumn('requester_email', 'text', (col) => col.notNull())
    .addColumn('topic', 'text', (col) => col.notNull())
    .addColumn('priority', 'text', (col) => col.notNull())
    .addColumn('description', 'text', (col) => col.notNull())
    .addColumn('status', 'text', (col) => col.notNull())
    .addColumn('language', 'text', (col) => col.notNull())
    .addColumn('page_secret', 'text', (col) => col.notNull().unique())
    .addColumn('sent_at', 'timestamptz', (col) => col.notNull())
    .execute();
}
