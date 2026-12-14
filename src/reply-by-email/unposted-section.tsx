import { inTallinn } from '../request-view/details.js';
import { conversationText } from '../request-view/conversation-text.js';
import { requestViewPath } from '../request-view/path.js';
import type { TriageSectionProps } from '../triage/section.js';
import './tables.js';
import { text } from './text.js';

/**
 * On the triage list: the emails that came to a reply address from
 * a person and were not posted, newest first, each with who sent it, its
 * request when known, why it was not posted and its text, until an
 * operator dismisses it. Auto-replies and bounces are never here. The
 * section is left out while it is empty, which it always is while
 * replying by email is off.
 */
export async function unpostedEmailsSection({ deps, lang }: TriageSectionProps) {
  const t = text[lang];
  const emails = await deps.db
    .selectFrom('received_emails')
    .leftJoin('requests', 'requests.id', 'received_emails.request_id')
    .select([
      'received_emails.id',
      'received_emails.from_address',
      'received_emails.subject',
      'received_emails.original_text',
      'received_emails.outcome',
      'received_emails.received_at',
      'requests.id as request_id',
      'requests.requester_name',
    ])
    .where('received_emails.outcome', '!=', 'posted')
    .orderBy('received_emails.received_at', 'desc')
    .orderBy('received_emails.id', 'desc')
    .execute();
  if (emails.length === 0) return null;

  return (
    <section class="triage-section" id="unposted-emails">
      <h2>{t.unpostedTitle}</h2>
      <p class="hint">{t.unpostedHint}</p>
      <ol class="unposted-emails">
        {emails.map((email) => (
          <li class="unposted-email">
            <dl>
              <dt>{t.from}</dt>
              <dd>{email.from_address}</dd>
              <dt>{t.request}</dt>
              <dd>
                {email.request_id === null ? (
                  t.noRequest
                ) : (
                  <a href={requestViewPath({ id: email.request_id })}>{email.requester_name}</a>
                )}
              </dd>
              <dt>{t.subject}</dt>
              <dd>{email.subject}</dd>
              <dt>{t.received}</dt>
              <dd>{conversationText[lang].at(inTallinn(email.received_at))}</dd>
              <dt>{t.why}</dt>
              <dd class="unposted-why">{t.reason[email.outcome as Exclude<typeof email.outcome, 'posted'>]}</dd>
            </dl>
            <details>
              <summary>{t.showText}</summary>
              <pre>{email.original_text}</pre>
            </details>
            <form method="post" action={`/received-emails/${email.id}/dismiss`}>
              <button type="submit">{t.dismiss}</button>
            </form>
          </li>
        ))}
      </ol>
    </section>
  );
}
