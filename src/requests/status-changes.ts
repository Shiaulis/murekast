import type { Generated } from 'kysely';
import type { Db } from '../db/database.js';
import '../accounts/tables.js';
import type { RequestStatus } from './lifecycle.js';

/**
 * The history of a request's status: one row per change, with the new
 * status, when, and which account did it. Assigning writes the first
 * row; the status picker writes one for every change, and unassigning one each time
 * a request comes back to New. The times a request
 * was sent and confirmed are columns on the request itself.
 */
export interface RequestStatusChangesTable {
  id: Generated<string>;
  request_id: string;
  /** The status the request changed to. */
  status: RequestStatus;
  changed_at: Date;
  /** The account that changed it. Empty when nobody signed in did. */
  changed_by: number | null;
}

declare module '../db/database.js' {
  interface Database {
    request_status_changes: RequestStatusChangesTable;
  }
}

/**
 * Records one status change. Call it in the same transaction as the change
 * itself, so the history never disagrees with the request.
 */
export async function recordStatusChange(
  trx: Db,
  change: { requestId: string; status: RequestStatus; at: Date; by: number | null },
): Promise<void> {
  await trx
    .insertInto('request_status_changes')
    .values({ request_id: change.requestId, status: change.status, changed_at: change.at, changed_by: change.by })
    .execute();
}

/** One status change as the request view shows it. */
export interface StatusChange {
  status: RequestStatus;
  at: Date;
  /** The display name of the account that did it, or empty. */
  byName: string | null;
}

/** A request's status changes, oldest first. */
export async function statusChangesOf(db: Db, requestId: string): Promise<StatusChange[]> {
  const rows = await db
    .selectFrom('request_status_changes')
    .leftJoin('accounts', 'accounts.id', 'request_status_changes.changed_by')
    .select(['request_status_changes.status', 'request_status_changes.changed_at', 'accounts.display_name'])
    .where('request_status_changes.request_id', '=', requestId)
    .orderBy('request_status_changes.changed_at')
    .orderBy('request_status_changes.id')
    .execute();
  return rows.map((row) => ({ status: row.status, at: row.changed_at, byName: row.display_name }));
}
