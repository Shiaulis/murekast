import type { Kysely } from 'kysely';

/**
 * The image a requester attached to a request: at most one per request.
 * In its own table rather than as a column of `requests`, so loading requests
 * never loads image bytes with them. Deleting a request deletes its image.
 * Only the checked type and the bytes are kept, not the file's name.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('request_images')
    .addColumn('request_id', 'bigint', (col) => col.primaryKey().references('requests.id').onDelete('cascade'))
    .addColumn('content_type', 'text', (col) => col.notNull())
    .addColumn('size', 'integer', (col) => col.notNull())
    .addColumn('data', 'bytea', (col) => col.notNull())
    .execute();
}
