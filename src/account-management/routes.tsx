import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  changeSignInEmailAndRole,
  createAccount,
  deactivateAccount,
  EmailTakenError,
  findAccount,
  LastOperatorError,
  listAccounts,
  normaliseEmail,
  type Account,
  type Role,
} from '../accounts/accounts.js';
import { requireOperator, type StaffEnv } from '../accounts/guard.js';
import type { AppDeps } from '../app.js';
import { isLanguage, type Language } from '../i18n.js';
import { Layout } from '../layout/layout.js';
import { staffHomePath } from '../sign-in/routes.js';
import { languageNames } from '../layout/text.js';
import { text } from './text.js';
import { sendDeactivationEmails } from '../unassign/unassigned-email.js';

export const accountsPath = '/staff/accounts';

const roles = ['operator', 'handler'] as const satisfies readonly Role[];

type Field = 'email' | 'displayName' | 'role' | 'language';
type Errors = Partial<Record<Field, keyof (typeof text)['et']['errors']>>;
type Values = Record<Field, string>;

const emailSchema = z.string().transform(normaliseEmail).pipe(z.email());
const nameSchema = z.string().trim().min(1).max(200);
const roleSchema = z.enum(roles);

/**
 * Account management, for operators only: the list of accounts, a form to
 * create one, and each account's page, where an operator changes its
 * sign-in email and role or deactivates it.
 *
 * - `GET /staff/accounts`, `POST /staff/accounts`
 * - `GET /staff/accounts/:id`, `POST /staff/accounts/:id`
 * - `POST /staff/accounts/:id/deactivate`
 */
export function accountManagementRoutes(deps: AppDeps): Hono<StaffEnv> {
  const routes = new Hono<StaffEnv>();
  const operatorOnly = requireOperator(deps);

  routes.get(accountsPath, operatorOnly, async (c) => {
    const values = { email: '', displayName: '', role: '', language: deps.settings.defaultLanguage };
    return c.html(<AccountList c={c} accounts={await listAccounts(deps.db)} values={values} errors={{}} />);
  });

  routes.post(accountsPath, operatorOnly, async (c) => {
    const form = await c.req.formData();
    const values: Values = {
      email: String(form.get('email') ?? ''),
      displayName: String(form.get('displayName') ?? ''),
      role: String(form.get('role') ?? ''),
      language: String(form.get('language') ?? deps.settings.defaultLanguage),
    };
    const errors: Errors = {};
    const email = emailSchema.safeParse(values.email);
    const displayName = nameSchema.safeParse(values.displayName);
    const role = roleSchema.safeParse(values.role);
    const language = offeredLanguage(c, values.language);
    if (!email.success) errors.email = 'email';
    if (!displayName.success) errors.displayName = 'displayName';
    if (!role.success) errors.role = 'role';
    if (!language) errors.language = 'language';

    if (email.success && displayName.success && role.success && language) {
      try {
        const account = await createAccount(deps.db, deps.clock, {
          email: email.data,
          displayName: displayName.data,
          role: role.data,
          language,
        });
        return c.redirect(`${accountsPath}/${account.id}`, 303);
      } catch (error) {
        if (!(error instanceof EmailTakenError)) throw error;
        errors.email = 'emailTaken';
      }
    }
    return c.html(<AccountList c={c} accounts={await listAccounts(deps.db)} values={values} errors={errors} />, 422);
  });

  routes.get(`${accountsPath}/:id`, operatorOnly, async (c) => {
    const account = await accountFromPath(deps, c);
    if (!account) return c.notFound();
    return c.html(<AccountPage c={c} account={account} values={account} errors={{}} />);
  });

  routes.post(`${accountsPath}/:id`, operatorOnly, async (c) => {
    const account = await accountFromPath(deps, c);
    if (!account) return c.notFound();
    if (!account.active) return c.html(<AccountPage c={c} account={account} values={account} errors={{}} />, 409);

    const form = await c.req.formData();
    const values = { email: String(form.get('email') ?? ''), role: String(form.get('role') ?? '') };
    const errors: Errors = {};
    const email = emailSchema.safeParse(values.email);
    const role = roleSchema.safeParse(values.role);
    if (!email.success) errors.email = 'email';
    if (!role.success) errors.role = 'role';

    if (email.success && role.success) {
      try {
        await changeSignInEmailAndRole(deps.db, account.id, { email: email.data, role: role.data });
        // Someone who just stepped down can no longer see this page.
        const stillOperator = account.id !== c.var.account.id || role.data === 'operator';
        return c.redirect(stillOperator ? `${accountsPath}/${account.id}` : staffHomePath, 303);
      } catch (error) {
        if (error instanceof EmailTakenError) errors.email = 'emailTaken';
        else if (error instanceof LastOperatorError) errors.role = 'lastOperator';
        else throw error;
      }
    }
    return c.html(<AccountPage c={c} account={account} values={values} errors={errors} />, 422);
  });

  routes.post(`${accountsPath}/:id/deactivate`, operatorOnly, async (c) => {
    const account = await accountFromPath(deps, c);
    if (!account) return c.notFound();
    try {
      const unassigned = await deactivateAccount(deps.db, account.id, { at: deps.clock.now(), by: c.var.account.id });
      await sendDeactivationEmails(deps, { requests: unassigned, holder: account.displayName, by: c.var.account.id });
    } catch (error) {
      if (!(error instanceof LastOperatorError)) throw error;
      return c.html(
        <AccountPage c={c} account={account} values={account} errors={{}} deactivateError="lastOperator" />,
        422,
      );
    }
    // Whoever deactivated themselves is signed out, and lands on the sign-in page.
    return c.redirect( account.id === c.var.account.id ? staffHomePath : `${accountsPath}/${account.id}`, 303);
  });

  return routes;
}

async function accountFromPath(deps: AppDeps, c: Context<StaffEnv>): Promise<Account | undefined> {
  const id = c.req.param('id');
  if (!id || !/^\d{1,9}$/.test(id)) return undefined;
  return findAccount(deps.db, Number(id));
}

function offeredLanguage(c: Context<StaffEnv>, value: string): Language | undefined {
  return isLanguage(value) && c.var.settings.languages.includes(value) ? value : undefined;
}

function AccountList(props: { c: Context<StaffEnv>; accounts: Account[]; values: Values; errors: Errors }) {
  const { c, accounts, values, errors } = props;
  const t = text[c.var.lang];
  const languages = c.var.settings.languages;
  return (
    <Layout c={c} title={t.title}>
      <h1>{t.title}</h1>
      <p>{t.intro}</p>
      <ul class="account-list">
        {accounts.map((account) => (
          <li class={account.active ? undefined : 'deactivated'}>
            <a href={`${accountsPath}/${account.id}`}>{account.displayName}</a>
            <span class="account-email">{account.email}</span>
            <span class="account-role">
              {t.roles[account.role]}
              {!account.active && <> · {t.deactivated}</>}
            </span>
          </li>
        ))}
      </ul>

      <h2>{t.newAccount}</h2>
      <form method="post" action={accountsPath} novalidate>
        {Object.keys(errors).length > 0 && (
          <p class="error" role="alert">
            {t.fixErrors}
          </p>
        )}
        <Field id="email" label={t.email} error={errors.email && t.errors[errors.email]}>
          <input type="email" id="email" name="email" value={values.email} autocomplete="off" {...described('email', errors.email)} />
        </Field>
        <Field id="displayName" label={t.name} error={errors.displayName && t.errors[errors.displayName]}>
          <input type="text" id="displayName" name="displayName" value={values.displayName} {...described('displayName', errors.displayName)} />
        </Field>
        <RoleChoice c={c} chosen={values.role} error={errors.role && t.errors[errors.role]} />
        {languages.length > 1 ? (
          <Field id="language" label={t.language} error={errors.language && t.errors[errors.language]}>
            <select id="language" name="language" {...described('language', errors.language)}>
              {languages.map((language) => (
                <option value={language} selected={values.language === language}>
                  {languageNames[language]}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <input type="hidden" name="language" value={languages[0]} />
        )}
        <button type="submit">{t.create}</button>
      </form>
    </Layout>
  );
}

function AccountPage(props: {
  c: Context<StaffEnv>;
  account: Account;
  values: { email: string; role: string };
  errors: Errors;
  deactivateError?: keyof (typeof text)['et']['errors'];
}) {
  const { c, account, values, errors } = props;
  const t = text[c.var.lang];
  const action = `${accountsPath}/${account.id}`;
  return (
    <Layout c={c} title={t.accountTitle(account.displayName)}>
      <p>
        <a href={accountsPath}>{t.backToList}</a>
      </p>
      <h1>{account.displayName}</h1>
      {!account.active ? (
        <>
          <p class="account-role">
            {t.roles[account.role]} · {t.deactivated}
          </p>
          <p>{account.email}</p>
          <p>{t.deactivatedBody}</p>
        </>
      ) : (
        <>
          <form method="post" action={action} novalidate>
            <Field id="email" label={t.email} hint={t.emailHint} error={errors.email && t.errors[errors.email]}>
              <input type="email" id="email" name="email" value={values.email} autocomplete="off" {...described('email', errors.email, true)} />
            </Field>
            <RoleChoice c={c} chosen={values.role} error={errors.role && t.errors[errors.role]} />
            <button type="submit">{t.save}</button>
          </form>

          <h2>{t.deactivateTitle}</h2>
          <p>{t.deactivateBody}</p>
          {props.deactivateError && (
            <p class="error" role="alert">
              {t.errors[props.deactivateError]}
            </p>
          )}
          <form method="post" action={`${action}/deactivate`}>
            <button type="submit" class="danger">
              {t.deactivate}
            </button>
          </form>
        </>
      )}
    </Layout>
  );
}

function RoleChoice(props: { c: Context<StaffEnv>; chosen: string; error?: string }) {
  const t = text[props.c.var.lang];
  return (
    <fieldset class="field roles" aria-invalid={props.error ? 'true' : undefined} aria-describedby={props.error ? 'role-error' : undefined}>
      <legend>{t.role}</legend>
      {props.error && (
        <p class="error" id="role-error">
          {props.error}
        </p>
      )}
      {roles.map((role) => (
        <label class="role">
          <input type="radio" name="role" value={role} checked={props.chosen === role} /> {t.roles[role]}
        </label>
      ))}
    </fieldset>
  );
}

function Field(props: { id: string; label: string; hint?: string; error?: string; children: unknown }) {
  return (
    <div class="field">
      <label for={props.id}>{props.label}</label>
      {props.hint && (
        <p class="hint" id={`${props.id}-hint`}>
          {props.hint}
        </p>
      )}
      {props.error && (
        <p class="error" id={`${props.id}-error`}>
          {props.error}
        </p>
      )}
      {props.children}
    </div>
  );
}

/** Links a field to its hint and error, so a screen reader reads them with it. */
function described(field: string, error: unknown, hasHint = false) {
  const ids = [hasHint ? `${field}-hint` : '', error ? `${field}-error` : ''].filter(Boolean).join(' ');
  return { 'aria-invalid': error ? 'true' : undefined, 'aria-describedby': ids || undefined };
}
