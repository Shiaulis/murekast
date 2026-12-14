import { languageNames } from '../layout/text.js';
import { priorityText, statusText } from '../requests/text.js';
import type { RequestViewProps } from './part.js';
import { text, type Moment } from './text.js';

/** Everything the requester sent, and when it was sent and confirmed. */
export function RequestDetails({ deps, request, lang }: RequestViewProps) {
  const t = text[lang];
  const topic = deps.settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;
  return (
    <>
      <p class="request-status">
        {t.status}: <strong>{statusText[lang][request.status]}</strong>
        <br />
        <span class="hint">{t.sent(inTallinn(request.sent_at))}</span>
        {request.confirmed_at && (
          <>
            <br />
            <span class="hint">{t.confirmed(inTallinn(request.confirmed_at))}</span>
          </>
        )}
      </p>
      <dl class="request-details">
        <dt>{t.name}</dt>
        <dd>{request.requester_name}</dd>
        <dt>{t.email}</dt>
        <dd>{request.requester_email}</dd>
        <dt>{t.topic}</dt>
        <dd>{topic}</dd>
        <dt>{t.priority}</dt>
        <dd>{priorityText[lang][request.priority].name}</dd>
        <dt>{t.language}</dt>
        <dd>{languageNames[request.language]}</dd>
        <dt>{t.description}</dt>
        <dd class="request-description">{request.description}</dd>
      </dl>
    </>
  );
}

/** A moment as it reads in Estonia: every time the app shows is Tallinn's. */
export function inTallinn(moment: Date): Moment {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Tallinn',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(moment);
  const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
  return {
    day: Number(part('day')),
    month: Number(part('month')),
    year: Number(part('year')),
    time: `${part('hour')}:${part('minute')}`,
  };
}
