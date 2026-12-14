import { listAccounts } from '../accounts/accounts.js';
import { inTallinn } from '../request-view/details.js';
import type { RequestViewProps } from '../request-view/part.js';
import { assignPath } from './paths.js';
import { text } from './text.js';

/**
 * In the request view's actions. On a New request, for operators: the form
 * that assigns it to an active account, themselves included. On an
 * Unconfirmed one, why it can't be assigned. On an assigned one, for
 * everyone who may open it: who the handler is and since when.
 */
export async function AssignAction({ deps, request, account, lang }: RequestViewProps) {
  const t = text[lang];

  if (request.handler_id !== null) {
    const handler = await deps.db
      .selectFrom('accounts')
      .select('display_name')
      .where('id', '=', request.handler_id)
      .executeTakeFirst();
    if (!handler) return null;
    return (
      <p class="request-action request-handler">
        <strong>{t.assignedTo(handler.display_name)}</strong>
        {request.assigned_at && (
          <>
            <br />
            <span class="hint">{t.assignedAt(inTallinn(request.assigned_at))}</span>
          </>
        )}
      </p>
    );
  }

  if (account.role !== 'operator') return null;
  if (request.status === 'unconfirmed') return <p class="hint request-action">{t.unconfirmedHint}</p>;
  if (request.status !== 'new') return null;

  const accounts = (await listAccounts(deps.db)).filter((each) => each.active);
  return (
    <form method="post" action={assignPath(request)} class="request-action assign-request">
      <div class="field">
        <label for="handler">{t.handler}</label>
        <select id="handler" name="handler" required>
          <option value="">{t.choose}</option>
          {accounts.map((each) => (
            <option value={String(each.id)}>{each.id === account.id ? t.me(each.displayName) : each.displayName}</option>
          ))}
        </select>
        <p class="hint">{t.assignHint}</p>
      </div>
      <button type="submit">{t.assign}</button>
    </form>
  );
}
