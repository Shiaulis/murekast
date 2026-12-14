import type { Account } from '../accounts/accounts.js';
import { findAccount } from '../accounts/accounts.js';
import type { Db } from '../db/database.js';
import type { Language } from '../i18n.js';
import type { RequestViewProps } from '../request-view/part.js';
import { mayUnassign } from '../requests/unassign.js';
import type { RequestRow } from '../requests/tables.js';
import { unassignPath } from './paths.js';
import { text } from './text.js';

/**
 * The display name of the account holding the request, when that is not
 * the one looking: an operator unassigning someone else's request.
 */
export async function otherHolder(db: Db, request: Pick<RequestRow, 'handler_id'>, account: Pick<Account, 'id'>): Promise<string | undefined> {
  if (request.handler_id === null || request.handler_id === account.id) return undefined;
  return (await findAccount(db, request.handler_id))?.displayName;
}

/**
 * The button that unassigns a request, so it goes back to the triage list.
 * It takes no reason: whoever wants to say why writes an ordinary note.
 * `holder` is the name of whoever holds it, when it is not the one unassigning.
 */
export function UnassignForm(props: { request: Pick<RequestRow, 'id'>; lang: Language; holder?: string }) {
  const t = text[props.lang];
  return (
    <form method="post" action={unassignPath(props.request)} class="request-action unassign">
      <h3>{t.title}</h3>
      <p class="hint">{props.holder === undefined ? t.hint : t.hintOther(props.holder)}</p>
      <button type="submit">{t.send}</button>
    </form>
  );
}

/** In the request view's actions, for the account holding the request or an operator, while it is not Done. */
export async function UnassignAction({ deps, request, account, lang }: RequestViewProps) {
  if (!mayUnassign(account, request)) return null;
  return <UnassignForm request={request} lang={lang} holder={await otherHolder(deps.db, request, account)} />;
}
