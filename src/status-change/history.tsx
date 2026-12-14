import { inTallinn } from '../request-view/details.js';
import type { RequestViewProps } from '../request-view/part.js';
import { statusText } from '../requests/text.js';
import { statusChangesOf } from '../requests/status-changes.js';
import { text } from './text.js';

/** In the request view's actions: every status change since it was assigned, with its time and who did it. */
export async function StatusHistory({ deps, request, lang }: RequestViewProps) {
  const changes = await statusChangesOf(deps.db, request.id);
  if (changes.length === 0) return null;
  const t = text[lang];
  return (
    <div class="request-action status-history">
      <h3>{t.history}</h3>
      <ol>
        {changes.map((change) => (
          <li class="status-history-entry">
            <strong>{statusText[lang][change.status]}</strong> <span class="hint">{t.historyEntry(inTallinn(change.at))}</span>
            {change.byName && <span>, {change.byName}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
