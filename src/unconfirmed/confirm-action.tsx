import { mayConfirmOrDelete } from '../requests/lifecycle.js';
import type { RequestViewProps } from '../request-view/part.js';
import { confirmPath } from './paths.js';
import { HeldMark } from './held-mark.js';
import { text } from './text.js';

/**
 * In the request view's actions: on an Unconfirmed request, whether it is
 * suspected spam and the button to confirm it by hand; on a request that
 * was confirmed by hand, which operator did it.
 */
export async function ConfirmByHandAction({ deps, request, account, lang }: RequestViewProps) {
  const t = text[lang];
  if (request.status === 'unconfirmed') {
    if (!mayConfirmOrDelete(account)) return null;
    return (
      <div class="request-action confirm-by-hand">
        {(request.held_by !== null || request.suspected_spam) && (
          <p>
            <HeldMark request={request} lang={lang} hint />
          </p>
        )}
        <form method="post" action={confirmPath(request)}>
          <p class="hint">{t.confirmHint}</p>
          <button type="submit">{t.confirm}</button>
        </form>
      </div>
    );
  }
  if (request.confirmed_how === 'hand' && request.confirmed_by !== null) {
    const operator = await deps.db
      .selectFrom('accounts')
      .select('display_name')
      .where('id', '=', request.confirmed_by)
      .executeTakeFirst();
    if (!operator) return null;
    return <p class="hint request-action">{t.confirmedBy(operator.display_name)}</p>;
  }
  return null;
}
