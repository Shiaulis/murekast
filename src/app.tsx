import { Hono } from 'hono';
import { accountManagementRoutes } from './account-management/routes.js';
import { assignmentRoutes } from './assignment/routes.js';
import { boardRoutes } from './board/routes.js';
import type { Clock } from './clock.js';
import type { Db } from './db/database.js';
import { createMailer, type EmailSender, type Mailer } from './email.js';
import { healthRoutes } from './health/routes.js';
import { homeRoutes } from './home/routes.js';
import { messagesRoutes } from './messages/routes.js';
import { notesRoutes } from './notes/routes.js';
import { chooseLanguage, type Language } from './i18n.js';
import { stylesheetRoutes } from './layout/stylesheet.js';
import { profileRoutes } from './profile/routes.js';
import { browserRules, ownFormsOnly } from './protection.js';
import { inboundWebhookPath, replyByEmailRoutes } from './reply-by-email/routes.js';
import { requestFormRoutes } from './request-form/routes.js';
import { requestImageRoutes } from './request-images/routes.js';
import { requestPageRoutes } from './request-page/routes.js';
import { requestViewRoutes } from './request-view/routes.js';
import type { Settings } from './settings.js';
import { signInRoutes } from './sign-in/routes.js';
import { statusChangeRoutes } from './status-change/routes.js';
import { triageRoutes } from './triage/routes.js';
import { unassignRoutes } from './unassign/routes.js';
import { unconfirmedRoutes } from './unconfirmed/routes.js';

/** What every routes module gets. Nothing else reaches the database, the time or email. */
export interface AppDeps {
  db: Db;
  settings: Settings;
  clock: Clock;
  mailer: Mailer;
}

/** What every handler finds on `c.var`. */
export interface AppEnv {
  Variables: {
    settings: Settings;
    lang: Language;
  };
}

export function createApp(parts: {
  db: Db;
  settings: Settings;
  clock: Clock;
  emailSender: EmailSender;
}): Hono<AppEnv> {
  const deps: AppDeps = {
    db: parts.db,
    settings: parts.settings,
    clock: parts.clock,
    mailer: createMailer(parts.settings, parts.emailSender),
  };

  const app = new Hono<AppEnv>();
  app.use(browserRules());
  app.use(ownFormsOnly(deps.settings, [inboundWebhookPath]));
  app.use(async (c, next) => {
    c.set('settings', deps.settings);
    await next();
  });
  app.use(chooseLanguage());

  // One routes module per area, one line each, in alphabetical order.
  app.route('/', accountManagementRoutes(deps));
  app.route('/', assignmentRoutes(deps));
  app.route('/', boardRoutes(deps));
  app.route('/', healthRoutes(deps));
  app.route('/', homeRoutes(deps));
  app.route('/', messagesRoutes(deps));
  app.route('/', notesRoutes(deps));
  app.route('/', profileRoutes(deps));
  app.route('/', replyByEmailRoutes(deps));
  app.route('/', requestFormRoutes(deps));
  app.route('/', requestImageRoutes(deps));
  app.route('/', requestPageRoutes(deps));
  app.route('/', requestViewRoutes(deps));
  app.route('/', unassignRoutes(deps));
  app.route('/', signInRoutes(deps));
  app.route('/', statusChangeRoutes(deps));
  app.route('/', stylesheetRoutes());
  app.route('/', triageRoutes(deps));
  app.route('/', unconfirmedRoutes(deps));

  return app;
}
