import type { Clock } from '../clock.js';
import type { Db } from '../db/database.js';
import { isLanguage } from '../i18n.js';
import type { Settings } from '../settings.js';
import { createAccount, type Account } from './accounts.js';

/**
 * What the setup command does (`src/setup.ts`): creates an operator. There
 * is no sign-up, so this is how a deployment gets its first operator, and
 * how the owner gets back in if every operator is locked out. Tests use it
 * for the same thing.
 */
export async function createOperator(
  db: Db,
  clock: Clock,
  settings: Settings,
  details: { email: string; displayName: string; language?: string },
): Promise<Account> {
  const language = details.language ?? settings.defaultLanguage;
  if (!isLanguage(language) || !settings.languages.includes(language)) {
    throw new Error(`The language must be one of: ${settings.languages.join(', ')}`);
  }
  return createAccount(db, clock, {
    email: details.email,
    displayName: details.displayName,
    role: 'operator',
    language,
  });
}
