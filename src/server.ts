import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { systemClock } from './clock.js';
import { connectToDatabase } from './db/database.js';
import { migrateToLatest } from './db/migrate.js';
import { emailSenderFromEnvironment } from './lettermint.js';
import { settingsFromEnvironment } from './settings.js';

const settings = settingsFromEnvironment(process.env);
/** Lettermint when its variables are set, otherwise emails are only logged. */
const emailSender = emailSenderFromEnvironment(process.env);
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}
const db = connectToDatabase(databaseUrl);

// Before serving, so a deploy never answers on an old schema: on Railway the
// health check (/healthz) passes only after this.
const migrated = await migrateToLatest(db);
console.log(migrated.length > 0 ? `Migrations run: ${migrated.join(', ')}` : 'Database is up to date');

const app = createApp({ db, settings, clock: systemClock, emailSender });
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port }, () => {
  console.log(`Murekast is listening on port ${port}`);
});
