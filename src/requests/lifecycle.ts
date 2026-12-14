import { randomBytes } from 'node:crypto';
import type { Account } from '../accounts/accounts.js';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/database.js';
import type { Language } from '../i18n.js';
import type { HeldBy } from '../request-form/held.js';
import type { Priority } from './priority.js';
import type { RequestRow } from './tables.js';
import './tables.js';
import { sendNewRequestEmails } from '../triage/new-request-email.js';

/**
 * The request lifecycle: a request's status and every rule that moves it.
 * Pages and emails call in here and never set a status themselves.
 * Assigning, and correcting topic and priority, are in `assign.ts` beside
 * this file; notes and the moves between the four assigned statuses are in
 * `work.ts`; unassigning, by hand or when an account is deactivated, is
 * in `unassign.ts`; the history of status changes is in
 * `status-changes.ts`.
 */

/** Every status a request can have. */
export type RequestStatus = 'unconfirmed' | 'new' | AssignedStatus;

/**
 * The statuses of a request a handler holds, in the order the board shows
 * them. Assigning (`assign.ts`) makes a New request To do; `work.ts` moves
 * it between these four.
 */
export const assignedStatuses = ['todo', 'in_progress', 'waiting', 'done'] as const;
export type AssignedStatus = (typeof assignedStatuses)[number];

/** How an Unconfirmed request became New: the requester opened the link, or an operator confirmed it by hand. */
export type ConfirmedHow = 'link' | 'hand';

/** What a requester sends through the form, already checked. */
export interface SentRequest {
  requesterName: string;
  requesterEmail: string;
  topic: string;
  priority: Priority;
  description: string;
  language: Language;
}

/**
 * A request is created as Unconfirmed, with a new request page secret. It
 * counts only once the requester confirms it from their email. Suspected
 * spam is kept the same way, marked, and the form sends it no email.
 */
export async function createRequest(
  { db, clock }: Pick<AppDeps, 'db' | 'clock'>,
  sent: SentRequest,
  marks: { suspectedSpam?: boolean; heldBy?: HeldBy } = {},
): Promise<RequestRow> {
  return db
    .insertInto('requests')
    .values({
      requester_name: sent.requesterName,
      requester_email: sent.requesterEmail,
      topic: sent.topic,
      priority: sent.priority,
      description: sent.description,
      language: sent.language,
      status: 'unconfirmed',
      page_secret: newPageSecret(),
      sent_at: clock.now(),
      suspected_spam: marks.suspectedSpam ?? false,
      held_by: marks.heldBy ?? null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

/**
 * The requester opened the link in an email: an Unconfirmed request becomes
 * New, recording when and that it was by link. A request that is already
 * confirmed is left as it is, so opening the link again changes nothing.
 * Returns the request as it now is, or undefined when no request has this
 * secret.
 */
export async function confirmByLink(deps: AppDeps, pageSecret: string): Promise<RequestRow | undefined> {
  const confirmed = await deps.db
    .updateTable('requests')
    .set({ status: 'new', confirmed_at: deps.clock.now(), confirmed_how: 'link' })
    .where('page_secret', '=', pageSecret)
    .where('status', '=', 'unconfirmed')
    .returningAll()
    .executeTakeFirst();
  if (confirmed) {
    await becameNew(deps, confirmed);
    return confirmed;
  }
  return deps.db.selectFrom('requests').selectAll().where('page_secret', '=', pageSecret).executeTakeFirst();
}

/**
 * An operator confirmed an Unconfirmed request by hand, for example after
 * the requester phoned because the email went to their spam folder. It becomes
 * New like any other, recording when and which operator. Only an active
 * operator may, and only on an Unconfirmed request: otherwise nothing
 * changes. Returns the request as it now is when it was confirmed.
 */
export async function confirmByHand(
  deps: AppDeps,
  account: Pick<Account, 'id' | 'role' | 'active'>,
  requestId: string,
): Promise<RequestRow | undefined> {
  if (!isActiveOperator(account)) return undefined;
  const confirmed = await deps.db
    .updateTable('requests')
    .set({ status: 'new', confirmed_at: deps.clock.now(), confirmed_how: 'hand', confirmed_by: account.id })
    .where('id', '=', requestId)
    .where('status', '=', 'unconfirmed')
    .returningAll()
    .executeTakeFirst();
  if (confirmed) await becameNew(deps, confirmed);
  return confirmed;
}

/**
 * An operator deletes a request, in any status: it is gone everywhere,
 * including its request page, which then shows the same not-found page as a
 * link that never existed. Spam is removed this way rather than given a
 * status. Only an active operator may. Returns whether a request was deleted.
 *
 * Tables that refer to a request (images, messages, notes) must delete their
 * rows with it (`on delete cascade`).
 */
export async function deleteRequest(
  deps: Pick<AppDeps, 'db'>,
  account: Pick<Account, 'role' | 'active'>,
  requestId: string,
): Promise<boolean> {
  if (!isActiveOperator(account)) return false;
  const deleted = await deps.db.deleteFrom('requests').where('id', '=', requestId).executeTakeFirst();
  return deleted.numDeletedRows > 0n;
}

/** Whether an account may confirm by hand and delete: an active operator. */
export function mayConfirmOrDelete(account: Pick<Account, 'role' | 'active'>): boolean {
  return isActiveOperator(account);
}

function isActiveOperator(account: Pick<Account, 'role' | 'active'>): boolean {
  return account.active && account.role === 'operator';
}

/**
 * A request just became New, however it was confirmed. Runs once per request,
 * right after the change is saved: by link (`confirmByLink`) or by hand
 * (`confirmByHand`). It sends the operator email.
 */
async function becameNew(deps: AppDeps, request: RequestRow): Promise<void> {
  await sendNewRequestEmails(deps, request);
}

/**
 * Who may open a request in the staff request view, and anything that
 * belongs to it (its image): every rule about it is here. An operator
 * may open any request. A handler may open only the requests assigned to
 * them, so never an Unconfirmed or New one, and never someone else's.
 */
export function mayOpenRequest(
  account: Pick<Account, 'id' | 'role' | 'active'>,
  request: Pick<RequestRow, 'status' | 'handler_id'>,
): boolean {
  if (!account.active) return false;
  if (account.role === 'operator') return true;
  return request.handler_id === account.id && (assignedStatuses as readonly string[]).includes(request.status);
}

/**
 * The request with this id, in any status, or undefined. Anything that isn't
 * a request id (letters, a huge number) finds nothing rather than failing.
 */
export async function findRequest(db: Db, id: string): Promise<RequestRow | undefined> {
  if (!/^[1-9][0-9]{0,17}$/.test(id)) return undefined;
  return db.selectFrom('requests').selectAll().where('id', '=', id).executeTakeFirst();
}

/** 32 random bytes, 43 characters in the link: long enough that nobody can guess it. */
function newPageSecret(): string {
  return randomBytes(32).toString('base64url');
}

/** Whether a value has the shape of a request page secret. Anything else can't match one. */
export function isPageSecret(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

/**
 * The link to a request's page, the same in every email to the requester.
 * Opening it confirms the request by link (see `confirmByLink`).
 */
export function requestPageUrl(baseUrl: string, request: Pick<RequestRow, 'page_secret'>): string {
  return `${baseUrl}/r/${request.page_secret}`;
}
