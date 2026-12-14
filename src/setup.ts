import { parseArgs } from 'node:util';
import { createOperator } from './accounts/setup.js';
import { systemClock } from './clock.js';
import { connectToDatabase } from './db/database.js';
import { migrateToLatest } from './db/migrate.js';
import { settingsFromEnvironment } from './settings.js';

/**
 * The setup command: creates an operator, so that someone can sign in when
 * there is no sign-up. Run it once against a new deployment:
 *
 *   npm run setup -- --email olev@example.com --name "Olev Operaator" --language et
 *
 * It reads the same environment variables as the app (`DATABASE_URL` and
 * the settings), and brings the database up to date first, so it also
 * works before the app has ever started.
 */
const usage = 'Usage: npm run setup -- --email <email> --name "<display name>" [--language <et|en>]';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      language: { type: 'string' },
    },
  });
  if (!values.email || !values.name) {
    throw new Error(usage);
  }

  const settings = settingsFromEnvironment(process.env);
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set');
  }

  const db = connectToDatabase(databaseUrl, { maxConnections: 1 });
  try {
    await migrateToLatest(db);
    const operator = await createOperator(db, systemClock, settings, {
      email: values.email,
      displayName: values.name,
      language: values.language,
    });
    console.log(
      `Operator created: ${operator.displayName} <${operator.email}>, language ${operator.language}.\n` +
        `They can now sign in at ${settings.baseUrl}/sign-in`,
    );
  } finally {
    await db.destroy();
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
