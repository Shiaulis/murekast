import type { Language } from '../i18n.js';
import type { RequestViewProps } from '../request-view/part.js';
import { assignedStatuses } from '../requests/lifecycle.js';
import { noteMaxLength } from '../requests/notes.js';
import { statusText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';
import { mayChangeStatus } from '../requests/work.js';
import { statusPath } from './paths.js';
import { text } from './text.js';

/**
 * The status picker: To do, In progress, Waiting or Done, and a note, which
 * Done needs. No dragging. After a refusal it is shown again with what was
 * picked and typed, and why.
 */
export function StatusForm(props: {
  request: Pick<RequestRow, 'id' | 'status'>;
  lang: Language;
  picked?: string;
  note?: string;
  error?: string;
}) {
  const t = text[props.lang];
  const picked = props.picked ?? props.request.status;
  return (
    <form method="post" action={statusPath(props.request)} class="request-action status-change">
      {props.error && (
        <p class="error" role="alert">
          {props.error}
        </p>
      )}
      <div class="field">
        <label for="status">{t.status}</label>
        <select id="status" name="status">
          {assignedStatuses.map((status) => (
            <option value={status} selected={status === picked}>
              {statusText[props.lang][status]}
            </option>
          ))}
        </select>
      </div>
      <div class="field">
        <label for="status-note">{t.note}</label>
        <textarea id="status-note" name="note" rows={3} maxlength={noteMaxLength}>
          {props.note ?? ''}
        </textarea>
        <p class="hint">{t.noteHint}</p>
      </div>
      <button type="submit">{t.change}</button>
      <p class="hint">{t.doneHint}</p>
    </form>
  );
}

/** In the request view's actions, for the handler holding the request and for operators. */
export function StatusAction({ request, account, lang }: RequestViewProps) {
  if (!mayChangeStatus(account, request)) return null;
  return <StatusForm request={request} lang={lang} />;
}
