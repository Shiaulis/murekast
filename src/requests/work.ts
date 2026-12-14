import { findAccount, type Account } from '../accounts/accounts.js';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/database.js';
import { sendDoneEmail } from '../status-change/done-email.js';
import { assignedStatuses, mayOpenRequest, type AssignedStatus } from './lifecycle.js';
import { checkNote, insertNote } from './notes.js';
import { unassignFromDeactivatedAccount } from './unassign.js';
import { recordStatusChange } from './status-changes.js';
import type { RequestRow } from './tables.js';
import './tables.js';

/**
 * Part of the request lifecycle: working on an assigned request. Adding a
 * note and moving the request among To do, In progress, Waiting and Done.
 * Every rule about who may do either is here; the pages only call in and
 * show the answer.
 */

type Who = Pick<Account, 'id' | 'role' | 'active'>;

/**
 * Whether an account may add a note to a request: the same people who may
 * open it, so the handler holding it or any operator. An operator may note
 * a request in any status, New and Unconfirmed included.
 */
export function mayAddNote(account: Who, request: Pick<RequestRow, 'status' | 'handler_id'>): boolean {
  return mayOpenRequest(account, request);
}

/**
 * Whether an account may change a request's status with the picker: the
 * handler holding it or any operator, and only while it is assigned (To do,
 * In progress, Waiting or Done). Unconfirmed and New requests have no
 * handler, so the picker is not for them.
 */
export function mayChangeStatus(account: Who, request: Pick<RequestRow, 'status' | 'handler_id'>): boolean {
  return mayOpenRequest(account, request) && request.handler_id !== null && isAssignedStatus(request.status);
}

export function isAssignedStatus(value: string): value is AssignedStatus {
  return (assignedStatuses as readonly string[]).includes(value);
}

/** Why a note was not added. `no request` also covers a request the account may not open. */
export type NoteRefusal = 'no request' | 'empty' | 'too long';

/** The handler holding the request, or any operator, adds a note. */
export async function addNote(
  deps: Pick<AppDeps, 'db' | 'clock'>,
  by: Who,
  requestId: string,
  typed: string,
): Promise<{ added: true } | { added: false; why: NoteRefusal }> {
  if (!isRequestId(requestId)) return { added: false, why: 'no request' };
  const at = deps.clock.now();
  return deps.db.transaction().execute(async (trx) => {
    const request = await lockRequest(trx, requestId);
    if (!request || !mayAddNote(by, request)) return { added: false, why: 'no request' } as const;
    const note = checkNote(typed);
    if (!note.ok) return { added: false, why: note.why } as const;
    await insertNote(trx, { requestId, authorId: by.id, body: note.body, at });
    return { added: true } as const;
  });
}

/**
 * Why a status was not changed:
 * - `no request`: there is no such request, or the account may not open it.
 * - `not assigned`: it is Unconfirmed or New, so it has no handler yet.
 * - `no status`: the status asked for is not To do, In progress, Waiting or Done.
 * - `note needed`: Done needs a note saying why.
 * - `too long`: the note is longer than allowed.
 */
export type StatusRefusal = 'no request' | 'not assigned' | 'no status' | 'note needed' | 'too long';

/**
 * `returnedToTriage` is set when the request went back to the triage list
 * instead of to the picked status (see `handlerIsGone`), so the caller can
 * say so.
 */
export type StatusResult =
  | { changed: boolean; request: RequestRow; returnedToTriage?: true }
  | { changed: false; why: StatusRefusal };

/**
 * The handler holding the request, or any operator, picks its status among
 * To do, In progress, Waiting and Done, with an optional note; Done needs
 * one. The note and the change are saved together or not at all, and the
 * change is recorded with its time. Each time the request enters Done the
 * requester gets the Done email; no other change emails them. Picking the
 * status it already has changes nothing, but saves a note if one was typed.
 * Moving a Done request out of Done when its handler's account has been
 * deactivated returns it to the triage list instead, New and unassigned,
 * marked as unassigned from that account: see `handlerIsGone`.
 */
export async function changeStatus(
  deps: AppDeps,
  by: Who,
  requestId: string,
  asked: { status: string; note: string },
): Promise<StatusResult> {
  if (!isRequestId(requestId)) return { changed: false, why: 'no request' };
  const at = deps.clock.now();

  const result = await deps.db.transaction().execute(async (trx): Promise<StatusResult & { enteredDone?: boolean }> => {
    const request = await lockRequest(trx, requestId);
    if (!request || !mayOpenRequest(by, request)) return { changed: false, why: 'no request' };
    if (!mayChangeStatus(by, request)) return { changed: false, why: 'not assigned' };
    if (!isAssignedStatus(asked.status)) return { changed: false, why: 'no status' };

    const note = checkNote(asked.note);
    if (!note.ok && note.why === 'too long') return { changed: false, why: 'too long' };
    if (!note.ok && asked.status === 'done' && request.status !== 'done') return { changed: false, why: 'note needed' };

    if (note.ok) await insertNote(trx, { requestId, authorId: by.id, body: note.body, at });
    if (asked.status === request.status) return { changed: false, request };

    if (request.status === 'done' && (await handlerIsGone(trx, request))) {
      const returned = await unassignFromDeactivatedAccount(trx, { requestId, accountId: request.handler_id!, at, by: by.id });
      return { changed: true, request: returned, returnedToTriage: true };
    }

    const moved = await moveStatus(trx, { requestId, status: asked.status, at, by: by.id });
    return { changed: true, request: moved, enteredDone: asked.status === 'done' };
  });

  if ('why' in result) return result;
  if (result.enteredDone) await sendDoneEmail(deps, result.request);
  return result.returnedToTriage
    ? { changed: true, request: result.request, returnedToTriage: true }
    : { changed: result.changed, request: result.request };
}

/**
 * Whether the account holding the request has been deactivated. A
 * deactivation leaves Done requests with the account, so this can only be
 * true of a Done request. When such a request leaves Done by any path (the
 * picker here, a requester's message in `messages.ts`), it is not moved
 * among the assigned statuses: it returns to the triage list, New and
 * unassigned, so it never sits open under an account that is gone.
 */
export async function handlerIsGone(trx: Db, request: Pick<RequestRow, 'handler_id'>): Promise<boolean> {
  if (request.handler_id === null) return false;
  const handler = await findAccount(trx, request.handler_id);
  return handler !== undefined && !handler.active;
}

/**
 * Moves an assigned request to another of the four statuses and records the
 * change, inside the caller's transaction. No check and no email: the caller
 * has decided. `by` is empty when nobody signed in did it, for example a
 * requester's message moving a Done request back to To do.
 */
export async function moveStatus(
  trx: Db,
  change: { requestId: string; status: AssignedStatus; at: Date; by: number | null },
): Promise<RequestRow> {
  const moved = await trx
    .updateTable('requests')
    .set({ status: change.status })
    .where('id', '=', change.requestId)
    .returningAll()
    .executeTakeFirstOrThrow();
  await recordStatusChange(trx, change);
  return moved;
}

/** Locked, so two changes at the same moment happen one after the other. */
function lockRequest(trx: Db, requestId: string) {
  return trx.selectFrom('requests').selectAll().where('id', '=', requestId).forUpdate().executeTakeFirst();
}

/** The same shape `findRequest` accepts: anything else can't be a request. */
function isRequestId(id: string): boolean {
  return /^[1-9][0-9]{0,17}$/.test(id);
}
