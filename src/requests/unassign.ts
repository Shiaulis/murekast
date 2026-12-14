import type { Generated } from 'kysely';
import type { Account } from '../accounts/accounts.js';
import '../accounts/tables.js';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/database.js';
import { mayOpenRequest } from './lifecycle.js';
import { recordStatusChange } from './status-changes.js';
import type { RequestRow } from './tables.js';
import './tables.js';

/**
 * Part of the request lifecycle: unassigning a request, so it goes back to
 * the triage list. Its handler unassigns it, an operator unassigns it from
 * whoever holds it, or the app unassigns it when the account holding it is
 * deactivated. Either way it becomes New, unassigned, with the change
 * recorded and a row here saying why. Every rule about who may unassign is
 * here; the pages only call in and show the answer.
 */

/** How a request was unassigned: by hand, by its handler or an operator, or because the account holding it was deactivated. */
export type UnassignedHow = 'by hand' | 'deactivated';

/** One row each time a request was unassigned. The newest one is the mark on a New request. */
export interface RequestUnassignmentsTable {
  id: Generated<string>;
  request_id: string;
  how: UnassignedHow;
  /** The account that held the request. */
  from_account: number;
  unassigned_at: Date;
  /** The operator who unassigned it when they did not hold it. Empty when the holder unassigned it, and for a deactivation. */
  unassigned_by: number | null;
}

declare module '../db/database.js' {
  interface Database {
    request_unassignments: RequestUnassignmentsTable;
  }
}

/** The statuses a request can be unassigned from: every assigned one but Done. */
export const openStatuses = ['todo', 'in_progress', 'waiting'] as const;

type Who = Pick<Account, 'id' | 'role' | 'active'>;

/**
 * Whether an account may unassign a request: a handler only a request they
 * hold, an operator any request, whoever holds it, so a request assigned to
 * the wrong handler can go back through the triage list. Only while it is To
 * do, In progress or Waiting. A Done request is not unassigned.
 */
export function mayUnassign(account: Who, request: Pick<RequestRow, 'status' | 'handler_id'>): boolean {
  return (
    account.active &&
    request.handler_id !== null &&
    (request.handler_id === account.id || account.role === 'operator') &&
    isOpen(request.status)
  );
}

function isOpen(status: string): boolean {
  return (openStatuses as readonly string[]).includes(status);
}

/**
 * Why a request was not unassigned:
 * - `no request`: there is no such request, or the account may not open it.
 * - `not assigned`: it is Unconfirmed or New, so nobody holds it.
 * - `done`: a Done request is not unassigned.
 */
export type UnassignRefusal = 'no request' | 'not assigned' | 'done';

/** A request that was just unassigned by hand: what the email to the operators needs. */
export interface Unassigned {
  request: RequestRow;
  /** The account that held it. */
  fromAccount: number;
}

/**
 * The account holding a request, or an operator, unassigns it, so it goes
 * back to the triage list. There is no reason to give: whoever wants to say
 * why writes an ordinary note. The request becomes New, unassigned; the
 * change is recorded with its time, and the request is marked as
 * unassigned. Both are saved together or not at all. The emails to the
 * operators are the caller's, after this returns.
 */
export async function unassign(
  deps: Pick<AppDeps, 'db' | 'clock'>,
  by: Who,
  requestId: string,
): Promise<({ unassigned: true } & Unassigned) | { unassigned: false; why: UnassignRefusal }> {
  if (!/^[1-9][0-9]{0,17}$/.test(requestId)) return { unassigned: false, why: 'no request' };
  const at = deps.clock.now();

  return deps.db.transaction().execute(async (trx) => {
    // Locked, so a status change or a second unassign at the same moment waits for this one.
    const request = await trx.selectFrom('requests').selectAll().where('id', '=', requestId).forUpdate().executeTakeFirst();
    if (!request || !mayOpenRequest(by, request)) return { unassigned: false, why: 'no request' } as const;
    if (request.handler_id === null) return { unassigned: false, why: 'not assigned' } as const;
    if (!mayUnassign(by, request)) return { unassigned: false, why: 'done' } as const;

    const now = await backToNew(trx, requestId, { at, by: by.id });
    await trx
      .insertInto('request_unassignments')
      .values({
        request_id: requestId,
        how: 'by hand',
        from_account: request.handler_id,
        unassigned_at: at,
        unassigned_by: request.handler_id === by.id ? null : by.id,
      })
      .execute();
    return { unassigned: true, request: now, fromAccount: request.handler_id } as const;
  });
}

/**
 * An account was deactivated: each request it holds that is not Done
 * becomes New, unassigned, marked as unassigned from that account, with the
 * change recorded. Its Done requests keep it as their handler. Call it in
 * the transaction of the deactivation, after the account is made inactive,
 * so nothing can be assigned to it in between. `by` is the operator who
 * deactivated it. Returns the requests it unassigned, oldest first, for the
 * email to the operators once the transaction is saved.
 */
export async function unassignRequestsOf(trx: Db, accountId: number, when: { at: Date; by: number | null }): Promise<RequestRow[]> {
  const held = await trx
    .selectFrom('requests')
    .select('id')
    .where('handler_id', '=', accountId)
    .where('status', 'in', [...openStatuses])
    .orderBy('id')
    .forUpdate()
    .execute();
  const unassigned: RequestRow[] = [];
  for (const request of held) {
    unassigned.push(await unassignFromDeactivatedAccount(trx, { requestId: request.id, accountId, ...when }));
  }
  return unassigned;
}

/**
 * Unassigns one request from a deactivated account, so it goes back to the
 * triage list: New, marked as unassigned from that account, with the change
 * recorded. Inside the caller's transaction, with the request locked. No
 * check: the caller has decided. Deactivating an account calls it for each
 * request that is not Done; it is also for a Done request that is opened
 * again when the account that handled it has gone, for example by a
 * requester's message, so it never goes back to someone who has left.
 * `by` is empty when nobody signed in did it.
 */
export async function unassignFromDeactivatedAccount(
  trx: Db,
  change: { requestId: string; accountId: number; at: Date; by: number | null },
): Promise<RequestRow> {
  const unassigned = await backToNew(trx, change.requestId, change);
  await trx
    .insertInto('request_unassignments')
    .values({ request_id: change.requestId, how: 'deactivated', from_account: change.accountId, unassigned_at: change.at })
    .execute();
  return unassigned;
}

/** Makes a request New and unassigned, and records the change. A request has a handler only while it is assigned. */
async function backToNew(trx: Db, requestId: string, when: { at: Date; by: number | null }): Promise<RequestRow> {
  const request = await trx
    .updateTable('requests')
    .set({ status: 'new', handler_id: null, assigned_at: null })
    .where('id', '=', requestId)
    .returningAll()
    .executeTakeFirstOrThrow();
  await recordStatusChange(trx, { requestId, status: 'new', at: when.at, by: when.by });
  return request;
}

/** Why a New request is marked Unassigned in the triage list. */
export interface UnassignedMark {
  how: UnassignedHow;
  /** The display name of the account that held it. */
  fromName: string;
  /** The display name of the operator who unassigned it when they did not hold it. */
  byName: string | null;
  at: Date;
}

/**
 * Why this request was unassigned, or undefined when it never was or has
 * been assigned again: the mark is only for a New request. A New request
 * that has ever been unassigned is still unassigned, so its newest row is
 * the reason.
 */
export async function unassignedMark(db: Db, request: Pick<RequestRow, 'id' | 'status'>): Promise<UnassignedMark | undefined> {
  if (request.status !== 'new') return undefined;
  const row = await db
    .selectFrom('request_unassignments')
    .innerJoin('accounts', 'accounts.id', 'request_unassignments.from_account')
    .leftJoin('accounts as unassigner', 'unassigner.id', 'request_unassignments.unassigned_by')
    .select([
      'request_unassignments.how',
      'request_unassignments.unassigned_at',
      'accounts.display_name',
      'unassigner.display_name as by_name',
    ])
    .where('request_unassignments.request_id', '=', request.id)
    .orderBy('request_unassignments.id', 'desc')
    .limit(1)
    .executeTakeFirst();
  return row && { how: row.how, fromName: row.display_name, byName: row.by_name, at: row.unassigned_at };
}
