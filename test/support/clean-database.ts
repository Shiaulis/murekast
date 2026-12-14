import { sql } from 'kysely';
import { afterAll, beforeEach } from 'vitest';
import { closeTestDatabase, testDatabase } from './database.js';

/**
 * Loaded for every test file (see vitest.config.ts): each test starts from
 * a clean database. Every table is found at run time and emptied, so a new
 * table needs nothing added here.
 */
beforeEach(async () => {
  const db = testDatabase();
  const { rows } = await sql<{ tablename: string }>`
    select tablename from pg_tables
    where schemaname = 'public' and tablename not like 'kysely_%'
  `.execute(db);
  if (rows.length === 0) return;
  const tables = sql.join(rows.map((row) => sql.id('public', row.tablename)));
  await sql`truncate table ${tables} restart identity cascade`.execute(db);
});

afterAll(async () => {
  await closeTestDatabase();
});
