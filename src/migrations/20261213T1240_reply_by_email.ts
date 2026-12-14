import { sql, type Kysely } from 'kysely';

/**
 * Replying by email. Only new tables: nothing existing changes, and
 * they stay empty while replying by email is off.
 *
 * - `reply_addresses`: the reply address of one request and one reader,
 *   the requester (`account_id` empty) or a staff account. Its token is the
 *   unguessable part of `reply+<token>@<reply domain>`. One per request and
 *   reader, so every email to them about it carries the same address.
 * - `received_emails`: every email received for a request that a person
 *   sent, posted or not. `inbound_id` is the delivering service's own id,
 *   so a webhook sent again is taken once. A posted one points at its
 *   message and keeps the original plain text beside it, for staff only;
 *   an unposted one keeps why (`outcome`) and its text, for the operator,
 *   until an operator dismisses it. No headers, HTML or other files are
 *   kept. Auto-replies and bounces are not kept at all.
 * - `message_images`: images that came with a message by email, checked
 *   and limited like the form's image. In their own table, beside
 *   `request_images`, which holds the form's one image per request.
 *
 * Deleting a request deletes all three with it.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('reply_addresses')
    .addColumn('token', 'text', (col) => col.primaryKey())
    .addColumn('request_id', 'bigint', (col) => col.notNull().references('requests.id').onDelete('cascade'))
    .addColumn('account_id', 'integer', (col) => col.references('accounts.id'))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex('reply_addresses_requester')
    .unique()
    .on('reply_addresses')
    .column('request_id')
    .where(sql.ref('account_id'), 'is', null)
    .execute();
  await db.schema
    .createIndex('reply_addresses_staff')
    .unique()
    .on('reply_addresses')
    .columns(['request_id', 'account_id'])
    .where(sql.ref('account_id'), 'is not', null)
    .execute();

  await db.schema
    .createTable('received_emails')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('inbound_id', 'text', (col) => col.notNull().unique())
    .addColumn('request_id', 'bigint', (col) => col.references('requests.id').onDelete('cascade'))
    .addColumn('message_id', 'bigint', (col) => col.references('request_messages.id').onDelete('cascade'))
    .addColumn('from_address', 'text', (col) => col.notNull())
    .addColumn('subject', 'text', (col) => col.notNull())
    .addColumn('original_text', 'text', (col) => col.notNull())
    .addColumn('outcome', 'text', (col) => col.notNull())
    .addColumn('received_at', 'timestamptz', (col) => col.notNull())
    .addCheckConstraint('received_emails_posted_has_message', sql`(outcome = 'posted') = (message_id is not null)`)
    .execute();
  await db.schema.createIndex('received_emails_request_id').on('received_emails').columns(['request_id', 'received_at']).execute();
  await db.schema.createIndex('received_emails_message_id').on('received_emails').column('message_id').execute();

  await db.schema
    .createTable('message_images')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .addColumn('message_id', 'bigint', (col) => col.notNull().references('request_messages.id').onDelete('cascade'))
    .addColumn('content_type', 'text', (col) => col.notNull())
    .addColumn('size', 'integer', (col) => col.notNull())
    .addColumn('data', 'bytea', (col) => col.notNull())
    .execute();
  await db.schema.createIndex('message_images_message_id').on('message_images').column('message_id').execute();
}
