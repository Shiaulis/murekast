import { connectToDatabase, type Db } from '../../src/db/database.js';

/**
 * The test database comes from TEST_DATABASE_URL and nowhere else, so tests
 * can never empty the database the app itself uses. Each worker and CI
 * point it at their own database.
 */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is not set. Create a database and point at it, for example:\n' +
        '  createdb murekast_test\n' +
        '  TEST_DATABASE_URL=postgres://localhost:5432/murekast_test npm test',
    );
  }
  const name = new URL(url).pathname.slice(1);
  if (!name.includes('test')) {
    throw new Error(
      `TEST_DATABASE_URL points at "${name}". Tests empty their database, so its name must contain "test".`,
    );
  }
  return url;
}

let db: Db | undefined;

/** One small pool per test file, shared by the cleaning and every app the file starts. */
export function testDatabase(): Db {
  db ??= connectToDatabase(testDatabaseUrl(), { maxConnections: 3 });
  return db;
}

export async function closeTestDatabase(): Promise<void> {
  await db?.destroy();
  db = undefined;
}
