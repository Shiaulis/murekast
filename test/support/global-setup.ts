import { sql } from 'kysely';
import { connectToDatabase } from '../../src/db/database.js';
import { migrateToLatest } from '../../src/db/migrate.js';
import { testDatabaseUrl } from './database.js';

/**
 * Runs once before the tests: empties the test database completely and runs
 * every migration, so a migration you are still writing is always applied
 * afresh.
 */
export default async function setup(): Promise<void> {
  const db = connectToDatabase(testDatabaseUrl(), { maxConnections: 1 });
  try {
    await sql`drop schema if exists public cascade`.execute(db);
    await sql`create schema public`.execute(db);
    await migrateToLatest(db);
  } finally {
    await db.destroy();
  }
}
