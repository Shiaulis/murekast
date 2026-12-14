import type { Kysely } from 'kysely';

/**
 * Notes on a request: internal comments only handlers and operators
 * see, each with its author and the time it was written. Deleting a request
 * deletes its notes. Status changes go into `request_status_changes`.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('request_notes')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('request_id', 'bigint', (col) => col.notNull().references('requests.id').onDelete('cascade'))
    .addColumn('author_id', 'integer', (col) => col.notNull().references('accounts.id'))
    .addColumn('body', 'text', (col) => col.notNull())
    .addColumn('written_at', 'timestamptz', (col) => col.notNull())
    .execute();
  await db.schema.createIndex('request_notes_request_id').on('request_notes').column('request_id').execute();
}
