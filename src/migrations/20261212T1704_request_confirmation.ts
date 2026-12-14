import type { Kysely } from 'kysely';

/**
 * When and how a request was confirmed. Empty while it is Unconfirmed.
 * `confirmed_how` is `link` for now; a later migration adds confirming by hand and its own
 * column for the operator who did it. Days waited count from `confirmed_at`.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('requests')
    .addColumn('confirmed_at', 'timestamptz')
    .addColumn('confirmed_how', 'text')
    .execute();
}
