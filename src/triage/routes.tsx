import { Hono } from 'hono';
import { requireOperator, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { triageSections } from './sections.js';
import { text } from './text.js';

/** Where the triage list is. */
export const triagePath = '/triage';

/** The triage list, `/triage`: the operator's one place to route requests from. Operators only. */
export function triageRoutes(deps: AppDeps): Hono<AppEnv> {
  const staff = new Hono<StaffEnv>();

  staff.get(triagePath, requireOperator(deps), (c) => {
    const lang = c.var.lang;
    const t = text[lang];
    return c.html(
      <Layout c={c} title={t.title}>
        <h1>{t.title}</h1>
        {triageSections.map((Section) => (
          <Section deps={deps} lang={lang} />
        ))}
      </Layout>,
    );
  });

  const routes = new Hono<AppEnv>();
  routes.route('/', staff);
  return routes;
}
