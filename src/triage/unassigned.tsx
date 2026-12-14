import { sql } from 'kysely';
import '../accounts/tables.js';
import { requestViewPath } from '../request-view/path.js';
import { daysWaited } from '../requests/days-waited.js';
import '../requests/notes.js';
import { priorities } from '../requests/priority.js';
import { priorityText } from '../requests/text.js';
import '../requests/unassign.js';
import { UnassignedLine } from '../unassign/unassigned-mark.js';
import { text as unassignedText } from '../unassign/text.js';
import type { TriageSectionProps } from './section.js';
import { text } from './text.js';

/**
 * The New requests that were unassigned: by their handler, by an
 * operator, or when the account holding them was deactivated. Each row says
 * which, by whom and when. Sorted like the New section. A request leaves
 * this section once it is assigned again, and the section is left out while
 * it is empty.
 */
export async function unassignedSection({ deps, lang }: TriageSectionProps) {
  const t = text[lang];
  const ut = unassignedText[lang];
  const now = deps.clock.now();
  const requests = await deps.db
    .selectFrom('requests')
    .innerJoin('request_unassignments as mark', 'mark.request_id', 'requests.id')
    .innerJoin('accounts', 'accounts.id', 'mark.from_account')
    .leftJoin('accounts as unassigner', 'unassigner.id', 'mark.unassigned_by')
    .select([
      'requests.id',
      'requests.requester_name',
      'requests.topic',
      'requests.priority',
      'requests.confirmed_at',
      'mark.how',
      'mark.unassigned_at',
      'accounts.display_name as from_name',
      'unassigner.display_name as by_name',
    ])
    .where('requests.status', '=', 'new')
    // Only the newest time it was unassigned.
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('request_unassignments as later')
            .select('later.id')
            .whereRef('later.request_id', '=', 'mark.request_id')
            .whereRef('later.id', '>', 'mark.id'),
        ),
      ),
    )
    .orderBy(sql`array_position(${[...priorities]}::text[], requests.priority)`)
    .orderBy('requests.confirmed_at')
    .orderBy('requests.id')
    .execute();
  if (requests.length === 0) return null;

  return (
    <section class="triage-section" id="unassigned">
      <h2>{ut.sectionTitle}</h2>
      <table class="triage-table">
        <thead>
          <tr>
            <th scope="col">{t.requester}</th>
            <th scope="col">{t.topic}</th>
            <th scope="col">{t.priority}</th>
            <th scope="col">{t.waited}</th>
            <th scope="col">{ut.why}</th>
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
              <td data-label={ut.why} class="unassigned-why">
                <UnassignedLine mark={{ how: request.how, fromName: request.from_name, byName: request.by_name, at: request.unassigned_at }} lang={lang} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
