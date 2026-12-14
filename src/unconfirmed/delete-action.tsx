import { mayConfirmOrDelete } from '../requests/lifecycle.js';
import type { RequestViewProps } from '../request-view/part.js';
import { deletePath } from './paths.js';
import { text } from './text.js';

/** In the request view's actions, for operators: a link to the page that asks before deleting. */
export function DeleteAction({ request, account, lang }: RequestViewProps) {
  if (!mayConfirmOrDelete(account)) return null;
  return (
    <p class="request-action delete-request">
      <a href={deletePath(request)}>{text[lang].delete}</a>
    </p>
  );
}
