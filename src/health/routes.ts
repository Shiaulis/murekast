import { Hono } from 'hono';
import { sql } from 'kysely';
import type { AppDeps, AppEnv } from '../app.js';

/** `/healthz` answers "ok" when the app can reach its database. For the host's health check. */
export function healthRoutes({ db }: AppDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/healthz', async (c) => {
    await sql`select 1`.execute(db);
    return c.text('ok');
  });

  return routes;
}
