import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import type { AppEnv } from '../app.js';

/** `public/styles`, two levels up from both `src/layout` and `dist/layout`. */
const stylesFolder = fileURLToPath(new URL('../../public/styles', import.meta.url));

/**
 * `/app.css` is every file in `public/styles` joined together, `base.css`
 * first. An area adds its own file there (for example `board.css`), so two
 * tickets never edit the same stylesheet. Plain CSS, served by the app.
 */
export function stylesheetRoutes(): Hono<AppEnv> {
  const files = readdirSync(stylesFolder)
    .filter((file) => file.endsWith('.css'))
    .sort((a, b) => Number(b === 'base.css') - Number(a === 'base.css') || a.localeCompare(b));
  const stylesheet = files
    .map((file) => `/* ${file} */\n${readFileSync(join(stylesFolder, file), 'utf8')}`)
    .join('\n');

  const routes = new Hono<AppEnv>();
  routes.get('/app.css', (c) => c.body(stylesheet, 200, { 'Content-Type': 'text/css; charset=utf-8' }));
  return routes;
}
