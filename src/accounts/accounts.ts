import { z } from 'zod';
import type { Clock } from '../clock.js';
import type { Db } from '../db/database.js';
import { allLanguages, type Language } from '../i18n.js';
import { unassignRequestsOf } from '../requests/unassign.js';
import type { RequestRow } from '../requests/tables.js';
import { endAllSessions } from './sessions.js';
import type { AccountsTable, Role } from './tables.js';
import type { Selectable } from 'kysely';

export type { Role } from './tables.js';

/**
 * An operator or a handler. Nothing here says how they sign in: that is the
 * sign-in method's business (`src/sign-in/`).
 */
export interface Account {
  id: number;
  email: string;
  displayName: string;
  role: Role;
  language: Language;
  active: boolean;
}

/** The form every email is stored and looked up in. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

const newAccountSchema = z.object({
  email: z.string().transform(normaliseEmail).pipe(z.email()),
  displayName: z.string().trim().min(1),
  role: z.enum(['operator', 'handler']),
  language: z.enum(allLanguages),
});

export interface NewAccount {
  email: string;
  displayName: string;
  role: Role;
  language: Language;
}

/** The email already belongs to an account, active or deactivated. */
export class EmailTakenError extends Error {
  constructor(email: string) {
    super(`An account with the email ${email} already exists`);
  }
}

/** The change would leave no active operator, so nobody could manage accounts. */
export class LastOperatorError extends Error {
  constructor() {
    super('This is the last active operator');
  }
}

/** Creates an active account. Throws if the details are wrong, and `EmailTakenError` if the email is taken. */
export async function createAccount(db: Db, clock: Clock, details: NewAccount): Promise<Account> {
  const parsed = newAccountSchema.safeParse(details);
  if (!parsed.success) {
    throw new Error(`The account's details are wrong:\n${z.prettifyError(parsed.error)}`);
  }
  const row = await db
    .insertInto('accounts')
    .values({
      email: parsed.data.email,
      display_name: parsed.data.displayName,
      role: parsed.data.role,
      language: parsed.data.language,
      created_at: clock.now(),
    })
    .onConflict((conflict) => conflict.column('email').doNothing())
    .returningAll()
    .executeTakeFirst();
  if (!row) throw new EmailTakenError(parsed.data.email);
  return toAccount(row);
}

/** The account with this id, active or not. */
export async function findAccount(db: Db, id: number): Promise<Account | undefined> {
  const row = await db.selectFrom('accounts').selectAll().where('id', '=', id).executeTakeFirst();
  return row && toAccount(row);
}

/** Every account, active ones first, then by name. */
export async function listAccounts(db: Db): Promise<Account[]> {
  const rows = await db
    .selectFrom('accounts')
    .selectAll()
    .orderBy('active', 'desc')
    .orderBy('display_name')
    .orderBy('id')
    .execute();
  return rows.map(toAccount);
}

/**
 * What only an operator changes: the email someone signs in with, and their
 * role. Both at once, so a refused change leaves neither. Throws
 * `EmailTakenError` if another account has the email, and
 * `LastOperatorError` rather than demote the last active operator.
 */
export async function changeSignInEmailAndRole(
  db: Db,
  id: number,
  change: { email: string; role: Role },
): Promise<void> {
  const email = normaliseEmail(change.email);
  try {
    await db.transaction().execute(async (trx) => {
      if (change.role !== 'operator') await refuseIfLastOperator(trx, id);
      await trx.updateTable('accounts').set({ email, role: change.role }).where('id', '=', id).execute();
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new EmailTakenError(email);
    throw error;
  }
}

/** What each person sets for themselves on their profile. */
export async function updateProfile(
  db: Db,
  id: number,
  profile: { displayName: string; language: Language },
): Promise<void> {
  await db
    .updateTable('accounts')
    .set({ display_name: profile.displayName, language: profile.language })
    .where('id', '=', id)
    .execute();
}

/**
 * Deactivates an account: from now on it cannot sign in, and every session
 * it has ends at once. Nothing is deleted, so its name stays on everything
 * it did. Throws `LastOperatorError` rather than deactivate the last active
 * operator.
 *
 * Everything that has to happen when someone leaves belongs in this one
 * transaction. Each request the account holds that is not Done is
 * unassigned and goes back to the triage list, New (`unassignRequestsOf`);
 * its Done requests keep it as their handler. `when.at` is now, and
 * `when.by` the operator deactivating it: both go into the requests' status
 * history. Returns the requests it unassigned, for the operators' email.
 */
export async function deactivateAccount(db: Db, id: number, when: { at: Date; by: number | null }): Promise<RequestRow[]> {
  return db.transaction().execute(async (trx) => {
    await refuseIfLastOperator(trx, id);
    await trx.updateTable('accounts').set({ active: false }).where('id', '=', id).execute();
    await endAllSessions(trx, id);
    // After the account is inactive, so nothing can be assigned to it in between.
    return unassignRequestsOf(trx, id, when);
  });
}

/**
 * Throws if the account is the only active operator. Locks the active
 * operators' rows, so two operators removing each other at the same moment
 * cannot both succeed.
 */
async function refuseIfLastOperator(trx: Db, id: number): Promise<void> {
  const operators = await trx
    .selectFrom('accounts')
    .select('id')
    .where('role', '=', 'operator')
    .where('active', '=', true)
    .orderBy('id')
    .forUpdate()
    .execute();
  if (operators.length === 1 && operators[0]!.id === id) throw new LastOperatorError();
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505';
}

/** The active account with this email, if there is one. */
export async function findActiveAccountByEmail(db: Db, email: string): Promise<Account | undefined> {
  const row = await db
    .selectFrom('accounts')
    .selectAll()
    .where('email', '=', normaliseEmail(email))
    .where('active', '=', true)
    .executeTakeFirst();
  return row && toAccount(row);
}

export function toAccount(row: Selectable<AccountsTable>): Account {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    language: row.language,
    active: row.active,
  };
}
