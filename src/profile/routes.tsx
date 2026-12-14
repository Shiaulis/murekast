import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { updateProfile } from '../accounts/accounts.js';
import { endSessionsOnOtherDevices, requireStaff, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps } from '../app.js';
import { isLanguage } from '../i18n.js';
import { Layout } from '../layout/layout.js';
import { languageNames } from '../layout/text.js';
import { text } from './text.js';

export const profilePath = '/staff/profile';

const nameSchema = z.string().trim().min(1).max(200);

type Errors = Partial<Record<'displayName' | 'language', true>>;

/**
 * Each person's own profile: display name and language, and signing out on
 * every other device. The sign-in email is shown but not changed here:
 * only an operator changes it, on account management.
 *
 * - `GET /staff/profile`, `POST /staff/profile`
 * - `POST /staff/profile/sign-out-everywhere`
 */
export function profileRoutes(deps: AppDeps): Hono<StaffEnv> {
  const routes = new Hono<StaffEnv>();
  const staffOnly = requireStaff(deps);

  routes.get(profilePath, staffOnly, (c) => {
    const { displayName, language } = c.var.account;
    const notice = c.req.query('saved') !== undefined ? 'saved' : c.req.query('signed-out') !== undefined ? 'signedOut' : undefined;
    return c.html(<Profile c={c} values={{ displayName, language }} errors={{}} notice={notice} />);
  });

  routes.post(profilePath, staffOnly, async (c) => {
    const form = await c.req.formData();
    const values = {
      displayName: String(form.get('displayName') ?? ''),
      language: String(form.get('language') ?? ''),
    };
    const displayName = nameSchema.safeParse(values.displayName);
    const language = values.language;
    const offered = isLanguage(language) && c.var.settings.languages.includes(language);
    if (!displayName.success || !offered) {
      const errors: Errors = { displayName: !displayName.success || undefined, language: !offered || undefined };
      return c.html(<Profile c={c} values={values} errors={errors} />, 422);
    }
    await updateProfile(deps.db, c.var.account.id, { displayName: displayName.data, language });
    return c.redirect(`${profilePath}?saved`, 303);
  });

  routes.post(`${profilePath}/sign-out-everywhere`, staffOnly, async (c) => {
    await endSessionsOnOtherDevices(c, deps);
    return c.redirect(`${profilePath}?signed-out`, 303);
  });

  return routes;
}

function Profile(props: {
  c: Context<StaffEnv>;
  values: { displayName: string; language: string };
  errors: Errors;
  notice?: 'saved' | 'signedOut';
}) {
  const { c, values, errors } = props;
  const t = text[c.var.lang];
  const languages = c.var.settings.languages;
  return (
    <Layout c={c} title={t.title}>
      <h1>{t.title}</h1>
      {props.notice && (
        <p class="notice" role="status">
          {props.notice === 'saved' ? t.saved : t.signedOutEverywhere}
        </p>
      )}
      <form method="post" action={profilePath} novalidate>
        <div class="field">
          <label for="displayName">{t.displayName}</label>
          <p class="hint" id="displayName-hint">
            {t.displayNameHint}
          </p>
          {errors.displayName && (
            <p class="error" id="displayName-error">
              {t.errors.displayName}
            </p>
          )}
          <input
            type="text"
            id="displayName"
            name="displayName"
            value={values.displayName}
            autocomplete="name"
            aria-invalid={errors.displayName ? 'true' : undefined}
            aria-describedby={errors.displayName ? 'displayName-hint displayName-error' : 'displayName-hint'}
          />
        </div>
        <div class="field">
          <label for="language">{t.language}</label>
          <p class="hint" id="language-hint">
            {t.languageHint}
          </p>
          {errors.language && (
            <p class="error" id="language-error">
              {t.errors.language}
            </p>
          )}
          <select
            id="language"
            name="language"
            aria-invalid={errors.language ? 'true' : undefined}
            aria-describedby={errors.language ? 'language-hint language-error' : 'language-hint'}
          >
            {languages.map((language) => (
              <option value={language} selected={values.language === language}>
                {languageNames[language]}
              </option>
            ))}
          </select>
        </div>
        <button type="submit">{t.save}</button>
      </form>

      <h2>{t.email}</h2>
      <p>{c.var.account.email}</p>
      <p class="hint">{t.emailNote}</p>

      <h2>{t.devicesTitle}</h2>
      <p>{t.devicesBody}</p>
      <form method="post" action={`${profilePath}/sign-out-everywhere`}>
        <button type="submit">{t.signOutEverywhere}</button>
      </form>
    </Layout>
  );
}
