import type { Kysely } from 'kysely';

/**
 * An operator may send back a request someone else holds. `sent_by` is the
 * account that sent it back when that is not the account holding it
 * (`from_account`); empty when the holder sent it back themselves, or when
 * the request came back by a deactivation.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('request_returns')
    .addColumn('sent_by', 'integer', (col) => col.references('accounts.id'))
    .execute();
}
