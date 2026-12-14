import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Kysely } from 'kysely';
import { Migrator, type Migration, type MigrationProvider } from 'kysely/migration';

/** `src/migrations` when run from source (tests), `dist/migrations` when built. */
const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Brings the database up to date. The one way migrations run: on start, in
 * tests and on deploy. Returns the names of the migrations it ran, and
 * throws if one fails.
 *
 * Migration files are named by UTC timestamp (`20261212T1830_requests.ts`).
 * Tickets are built in parallel, so a file can arrive that sorts before one
 * already applied: `allowUnorderedMigrations` runs it anyway.
 */
export async function migrateToLatest(
  db: Kysely<any>,
  folder: string = migrationsFolder,
): Promise<string[]> {
  const migrator = new Migrator({
    db,
    provider: migrationsIn(folder),
    allowUnorderedMigrations: true,
  });
  const { error, results } = await migrator.migrateToLatest();
  const failed = results?.find((result) => result.status === 'Error');
  if (error !== undefined || failed !== undefined) {
    throw new Error(`Migration failed${failed ? `: ${failed.migrationName}` : ''}`, {
      cause: error,
    });
  }
  return (results ?? []).map((result) => result.migrationName);
}

/**
 * Every `.ts` or `.js` file in the folder is a migration, so adding one
 * needs no list to be edited. (Kysely's own FileMigrationProvider imports
 * from inside node_modules, where Vitest can't load TypeScript.)
 */
function migrationsIn(folder: string): MigrationProvider {
  return {
    async getMigrations() {
      const migrations: Record<string, Migration> = {};
      for (const file of await migrationFiles(folder)) {
        const name = file.replace(/\.(ts|js)$/, '');
        const module: unknown = await import(pathToFileURL(join(folder, file)).href);
        if (!isMigration(module)) {
          throw new Error(`Migration ${file} must export an "up" function`);
        }
        migrations[name] = module;
      }
      return migrations;
    },
  };
}

async function migrationFiles(folder: string): Promise<string[]> {
  try {
    const files = await readdir(folder);
    return files.filter((file) => /\.(ts|js)$/.test(file) && !file.endsWith('.d.ts'));
  } catch (error) {
    // No migration has been written yet, so the build has no such folder.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

function isMigration(module: unknown): module is Migration {
  return typeof (module as Migration | null)?.up === 'function';
}
