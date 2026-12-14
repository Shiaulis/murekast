import type { Account } from '../accounts/accounts.js';
import '../accounts/tables.js';
import type { AppDeps } from '../app.js';
import { sendAssignedEmail } from '../assignment/assigned-email.js';
import { priorities, type Priority } from './priority.js';
import { recordStatusChange } from './status-changes.js';
import type { RequestRow } from './tables.js';
import './tables.js';

/**
 * Part of the request lifecycle: assigning a request, and correcting its
 * topic and priority. Every rule about who may do either is here; the pages
 * only call in and show the answer.
 */

/**
 * Why a request was not assigned:
 * - `not operator`: only an operator assigns.
 * - `no request`: there is no such request.
 * - `unconfirmed`: nothing unchecked reaches a handler.
 * - `not new`: it is already assigned. Moving it to someone else is not
 *   done here; whoever holds it, or an operator, unassigns it first (`unassign.ts`).
 * - `no handler`: the account chosen doesn't exist or is deactivated.
 */
export type AssignRefusal = 'not operator' | 'no request' | 'unconfirmed' | 'not new' | 'no handler';

export type AssignResult = { assigned: true; request: RequestRow } | { assigned: false; why: AssignRefusal };

/**
 * An operator assigns a New request to an active account, a handler or an
 * operator, themselves included. The request becomes To do, the handler and
 * the time are recorded, and the handler gets an email. Anything else is
 * refused and changes nothing.
 */
export async function assignRequest(
  deps: AppDeps,
  by: Pick<Account, 'id' | 'role' | 'active'>,
  requestId: string,
  handlerId: number,
): Promise<AssignResult> {
  if (!by.active || by.role !== 'operator') return { assigned: false, why: 'not operator' };
  if (!isRequestId(requestId)) return { assigned: false, why: 'no request' };
  const now = deps.clock.now();

  const result = await deps.db.transaction().execute(async (trx): Promise<
    { assigned: true; request: RequestRow; handler: HandlerRow } | { assigned: false; why: AssignRefusal }
  > => {
    // Locked, so of two operators assigning at the same moment only the first one does.
    const request = await trx.selectFrom('requests').select('status').where('id', '=', requestId).forUpdate().executeTakeFirst();
    if (!request) return { assigned: false, why: 'no request' };
    if (request.status === 'unconfirmed') return { assigned: false, why: 'unconfirmed' };
    if (request.status !== 'new') return { assigned: false, why: 'not new' };

    const handler = Number.isSafeInteger(handlerId)
      ? await trx
          .selectFrom('accounts')
          .select(['id', 'email', 'language'])
          .where('id', '=', handlerId)
          .where('active', '=', true)
          .forShare()
          .executeTakeFirst()
      : undefined;
    if (!handler) return { assigned: false, why: 'no handler' };

    const assigned = await trx
      .updateTable('requests')
      .set({ status: 'todo', handler_id: handler.id, assigned_at: now })
      .where('id', '=', requestId)
      .returningAll()
      .executeTakeFirstOrThrow();
    await recordStatusChange(trx, { requestId, status: 'todo', at: now, by: by.id });
    return { assigned: true, request: assigned, handler };
  });

  if (!result.assigned) return result;
  await sendAssignedEmail(deps, result.request, result.handler);
  return { assigned: true, request: result.request };
}

type HandlerRow = { id: number; email: string; language: Account['language'] };

/** Why a topic and priority were not saved. */
export type CorrectionRefusal = 'not operator' | 'no request' | 'no topic' | 'no priority';

/**
 * An operator corrects a request's topic and priority: on any request, in
 * any status, at any time. Priority only sorts and labels, so nothing else
 * about the request changes and nobody gets an email.
 */
export async function correctTopicAndPriority(
  { db, settings }: Pick<AppDeps, 'db' | 'settings'>,
  by: Pick<Account, 'role' | 'active'>,
  requestId: string,
  corrected: { topic: string; priority: string },
): Promise<{ corrected: true } | { corrected: false; why: CorrectionRefusal }> {
  if (!by.active || by.role !== 'operator') return { corrected: false, why: 'not operator' };
  if (!isRequestId(requestId)) return { corrected: false, why: 'no request' };
  if (!settings.topics.some((topic) => topic.key === corrected.topic)) return { corrected: false, why: 'no topic' };
  if (!isPriority(corrected.priority)) return { corrected: false, why: 'no priority' };

  const saved = await db
    .updateTable('requests')
    .set({ topic: corrected.topic, priority: corrected.priority })
    .where('id', '=', requestId)
    .returning('id')
    .executeTakeFirst();
  return saved ? { corrected: true } : { corrected: false, why: 'no request' };
}

function isPriority(value: string): value is Priority {
  return (priorities as readonly string[]).includes(value);
}

/** The same shape `findRequest` accepts: anything else can't be a request. */
function isRequestId(id: string): boolean {
  return /^[1-9][0-9]{0,17}$/.test(id);
}
