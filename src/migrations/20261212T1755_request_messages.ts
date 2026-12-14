import { sql, type Kysely } from 'kysely';

/**
 * Messages on a request: what the requester and whoever holds the
 * request write to each other. `author_id` is the account that wrote it,
 * empty when the requester did. `signed_by` is the account whose display
 * name the requester sees under a staff message: the handler holding the
 * request when it was written, or the operator who wrote it while it was
 * New. Deleting a request deletes its messages.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('request_messages')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('request_id', 'bigint', (col) => col.notNull().references('requests.id').onDelete('cascade'))
    .addColumn('author_id', 'integer', (col) => col.references('accounts.id'))
    .addColumn('signed_by', 'integer', (col) => col.references('accounts.id'))
    .addColumn('body', 'text', (col) => col.notNull())
    .addColumn('written_at', 'timestamptz', (col) => col.notNull())
    .addCheckConstraint('request_messages_signed_when_staff', sql`(author_id is null) = (signed_by is null)`)
    .execute();
  await db.schema.createIndex('request_messages_request_id').on('request_messages').column('request_id').execute();
}
