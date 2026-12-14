import { Hono } from 'hono';
import type { AppDeps, AppEnv } from '../app.js';
import { Layout } from '../layout/layout.js';
import { text } from './text.js';

export function homeRoutes(_deps: AppDeps): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();

  routes.get('/', (c) => {
    const t = text[c.var.lang];
    return c.html(
      <Layout c={c} title={t.title} footer={<a href="/sign-in">{t.staffSignIn}</a>}>
        <div class="home">
          <div class="home-intro">
            <h1>{t.title}</h1>
            <p>{t.intro}</p>
            <p>
              <a class="button" href="/request">
                {t.sendRequest}
              </a>
            </p>
          </div>
          <section class="home-steps" aria-labelledby="how-it-works">
            <h2 id="how-it-works">{t.howItWorks}</h2>
            <ol>
              {t.steps.map((step) => (
                <li>
                  <strong>{step.title}</strong>
                  <span>{step.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </Layout>,
    );
  });

  return routes;
}
