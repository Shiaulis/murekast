import { requestViewPath } from '../request-view/path.js';
import type { TriageSectionProps } from '../triage/section.js';
import { HeldMark } from './held-mark.js';
import { text } from './text.js';

/**
 * The Unconfirmed section of the triage list: requests the requester has
 * not confirmed yet, suspected spam among them and marked. Nothing here
 * sends a notification. Newest first. The triage list is for operators
 * only, so handlers never see it.
 */
export async function unconfirmedSection({ deps, lang }: TriageSectionProps) {
  const t = text[lang];
  const requests = await deps.db
    .selectFrom('requests')
    .selectAll()
    .where('status', '=', 'unconfirmed')
    .orderBy('sent_at', 'desc')
    .orderBy('id', 'desc')
    .execute();

  return (
    <section class="triage-section" id="unconfirmed">
      <h2>{t.sectionTitle}</h2>
      <p class="hint">{t.sectionHint}</p>
      {requests.length === 0 ? (
        <p class="hint">{t.sectionEmpty}</p>
      ) : (
        <table class="triage-table">
          <thead>
            <tr>
              <th scope="col">{t.requester}</th>
              <th scope="col">{t.email}</th>
              <th scope="col">{t.topic}</th>
              <th scope="col">{t.sent}</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr class="triage-row">
                <td data-label={t.requester}>
                  <a href={requestViewPath(request)}>{request.requester_name}</a>
                  {(request.held_by !== null || request.suspected_spam) && (
                    <>
                      {' '}
                      <HeldMark request={request} lang={lang} />
                    </>
                  )}
                </td>
                <td data-label={t.email}>{request.requester_email}</td>
                <td data-label={t.topic}>
                  {deps.settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic}
                </td>
                <td data-label={t.sent}>{inTallinn(request.sent_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** For example `14.12.2026 10:00`, as it reads in Estonia. */
function inTallinn(moment: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Tallinn',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(moment);
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}.${part('year')} ${part('hour')}:${part('minute')}`;
}
