import type { Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.createTable('earlier_name').addColumn('id', 'integer').execute();
}
