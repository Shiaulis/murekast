import type { Account, Role } from '../../src/accounts/accounts.js';
import { createOperator as setUpOperator } from '../../src/accounts/setup.js';
import type { Language } from '../../src/i18n.js';
import type { Browser, TestApp } from './app.js';
import { testDatabase } from './database.js';

/**
 * Operators and handlers for tests. The first operator comes from the setup
 * command's logic, as on a real deployment; every other account is created
 * by an operator on the account management page, and signing in goes
 * through the real sign-in page and the outbox.
 *
 *   const app = startApp();
 *   const operator = await signedInOperator(app);     // a Browser
 *   const handler = await signedInHandler(app, { email: 'hele@example.com' });
 *   await operator.get('/staff');
 */
export interface StaffDetails {
  email?: string;
  displayName?: string;
  language?: Language;
}

/** Creates an operator the way the setup command does (`npm run setup`). */
export async function createOperator(app: TestApp, details: StaffDetails = {}): Promise<Account> {
  const account = await setUpOperator(testDatabase(), app.clock, app.settings, {
    email: details.email ?? 'operator.olev@example.com',
    displayName: details.displayName ?? 'Olev Operaator',
    language: details.language,
  });
  created.set(account.email, { app, id: account.id });
  return account;
}

/**
 * Creates a handler the way an operator does, on the account management
 * page. The operator doing it is the one `signedInOperator` signed in, or,
 * if the test has none yet, a helper operator of its own
 * (`helper.operator@example.com`). No email is sent to the handler.
 */
export function createHandler(app: TestApp, details: StaffDetails = {}): Promise<Account> {
  return createAccountOnPage(app, {
    email: details.email ?? 'handler.hele@example.com',
    displayName: details.displayName ?? 'Hele Handler',
    role: 'handler',
    language: details.language ?? app.settings.defaultLanguage,
  });
}

/**
 * Deactivates an account that `createOperator` or `createHandler` created,
 * the way an operator does: on its account page. Fails if it is the last
 * active operator, as the page refuses that.
 */
export async function deactivate(email: string): Promise<void> {
  const account = created.get(email.trim().toLowerCase());
  if (!account) throw new Error(`${email} was not created by the test helpers`);
  const address = `/staff/accounts/${account.id}/deactivate`;
  let result = await postAsOperator(await accountManager(account.app), address);
  if (result === 'not an operator') result = await postAsOperator(await accountManager(account.app, true), address);
  if (result === 'not an operator' || result.status !== 200) {
    throw new Error(`Deactivating ${email} failed: ${result === 'not an operator' ? result : result.page}`);
  }
}

/** Signs a browser in as an existing account: asks for a link, opens it from the outbox, presses the button. */
export async function signIn(app: TestApp, browser: Browser, email: string): Promise<void> {
  await browser.post('/sign-in', { email });
  const link = app.outbox.to(email.trim().toLowerCase()).at(-1)?.links[0];
  if (!link) throw new Error(`No sign-in email was sent to ${email}`);
  await browser.get(link);
  const page = await browser.post(link);
  if (page.status !== 200) throw new Error(`Signing in as ${email} failed: ${page.status}`);
}

/** A new browser, signed in as a new operator. */
export async function signedInOperator(app: TestApp, details: StaffDetails = {}): Promise<Browser> {
  const account = await createOperator(app, details);
  const browser = app.browser();
  await signIn(app, browser, account.email);
  if (!managers.has(app)) managers.set(app, Promise.resolve(browser));
  return browser;
}

/** A new browser, signed in as a new handler. */
export async function signedInHandler(app: TestApp, details: StaffDetails = {}): Promise<Browser> {
  const account = await createHandler(app, details);
  const browser = app.browser();
  await signIn(app, browser, account.email);
  return browser;
}

/** The operator's browser that `createHandler` works in, one per app. */
const managers = new WeakMap<TestApp, Promise<Browser>>();
const helperCreated = new WeakSet<TestApp>();
const helperEmail = 'helper.operator@example.com';

/** Accounts the helpers created, by email, so `deactivate` can find their page. Each test makes its own. */
const created = new Map<string, { app: TestApp; id: number }>();

function accountManager(app: TestApp, fresh = false): Promise<Browser> {
  let manager = fresh ? undefined : managers.get(app);
  if (!manager) {
    manager = (async () => {
      const browser = app.browser();
      if (!helperCreated.has(app)) {
        await createOperator(app, { email: helperEmail, displayName: 'Abi Operaator' });
        helperCreated.add(app);
      }
      await signIn(app, browser, helperEmail);
      return browser;
    })();
    managers.set(app, manager);
  }
  return manager;
}

async function createAccountOnPage(
  app: TestApp,
  details: { email: string; displayName: string; role: Role; language: Language },
): Promise<Account> {
  let id = await tryCreatingOnPage(await accountManager(app), details);
  if (id === 'not an operator') {
    // The test's operator has signed out, stepped down or timed out: use the helper operator.
    id = await tryCreatingOnPage(await accountManager(app, true), details);
  }
  if (typeof id !== 'number') throw new Error(`Creating the account ${details.email} failed: ${id}`);
  const email = details.email.trim().toLowerCase();
  created.set(email, { app, id });
  return {
    id,
    email,
    displayName: details.displayName.trim(),
    role: details.role,
    language: details.language,
    active: true,
  };
}

/** Posts the account management form. The new account's id, or why it failed. */
async function tryCreatingOnPage(
  operator: Browser,
  details: { email: string; displayName: string; role: Role; language: Language },
): Promise<number | string> {
  const result = await postAsOperator(operator, '/staff/accounts', details);
  if (result === 'not an operator') return result;
  const id = /^\/staff\/accounts\/(\d+)$/.exec(result.location);
  return result.status === 200 && id ? Number(id[1]) : `${result.status}\n${result.page}`;
}

/** Posts a form as the operator, and leaves the browser where the test left it. */
async function postAsOperator(
  operator: Browser,
  address: string,
  fields: Record<string, string> = {},
): Promise<'not an operator' | { status: number; location: string; page: string }> {
  const before = operator.location;
  const response = await operator.post(address, fields);
  const location = operator.location;
  operator.location = before;
  if (response.status === 403 || location.startsWith('/sign-in')) return 'not an operator';
  return { status: response.status, location, page: await response.text() };
}
