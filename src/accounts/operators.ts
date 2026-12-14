import type { Db } from '../db/database.js';
import { toAccount, type Account } from './accounts.js';
import './tables.js';

/** Every active operator, oldest account first: who gets the email about each new request. */
export async function activeOperators(db: Db): Promise<Account[]> {
  const rows = await db
    .selectFrom('accounts')
    .selectAll()
    .where('role', '=', 'operator')
    .where('active', '=', true)
    .orderBy('id')
    .execute();
  return rows.map(toAccount);
}
