import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

/**
 * The tables, as Kysely sees them. It starts empty: the area that owns a
 * table adds it from its own file, so two tickets never edit this one.
 *
 *   // src/requests/tables.ts
 *   export interface RequestsTable { id: Generated<number>; ... }
 *
 *   declare module '../db/database.js' {
 *     interface Database {
 *       requests: RequestsTable;
 *     }
 *   }
 */
export interface Database {}

export type Db = Kysely<Database>;

export function connectToDatabase(databaseUrl: string, options: { maxConnections?: number } = {}): Db {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: options.maxConnections ?? 10 });
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
}
