import { sql } from 'kysely';
import { requestViewPath } from '../request-view/path.js';
import { daysWaited } from '../requests/days-waited.js';
import { priorities } from '../requests/priority.js';
import { priorityText } from '../requests/text.js';
import '../requests/unassign.js';
import type { TriageSectionProps } from './section.js';
import { text } from './text.js';

/**
 * The New requests: confirmed and not yet assigned. Sorted by priority
 * (Urgent first), then by how long each has waited (longest first). A New
 * request that was unassigned is in its own section, `unassigned.tsx`.
 */
export async function newRequestsSection({ deps, lang }: TriageSectionProps) {
  const t = text[lang];
  const now = deps.clock.now();
  const requests = await deps.db
    .selectFrom('requests')
    .selectAll()
    .where('status', '=', 'new')
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('request_unassignments').select('request_unassignments.id').whereRef('request_unassignments.request_id', '=', 'requests.id'))),
    )
    .orderBy(sql`array_position(${[...priorities]}::text[], priority)`)
    .orderBy('confirmed_at')
    .orderBy('id')
    .execute();

  return (
    <section class="triage-section" id="new">
      <h2>{t.newTitle}</h2>
      {requests.length === 0 ? (
        <p class="hint">{t.newEmpty}</p>
      ) : (
        <table class="triage-table">
          <thead>
            <tr>
              <th scope="col">{t.requester}</th>
              <th scope="col">{t.topic}</th>
              <th scope="col">{t.priority}</th>
              <th scope="col">{t.waited}</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr class="triage-row">
                <td data-label={t.requester}>
                  <a href={requestViewPath(request)}>{request.requester_name}</a>
                </td>
                <td data-label={t.topic}>
                  {deps.settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic}
                </td>
                <td data-label={t.priority} class={`priority priority-${request.priority}`}>
                  {priorityText[lang][request.priority].name}
                </td>
                <td data-label={t.waited}>{t.days(daysWaited(request.confirmed_at ?? now, now))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
