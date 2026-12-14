import type { Language } from '../i18n.js';
import { priorityText, statusText } from '../requests/text.js';
import type { Message } from '../requests/messages.js';
import type { RequestRow } from '../requests/tables.js';
import type { Settings } from '../settings.js';
import { RequestPageMessages, type RefusedMessage } from './messages.js';
import { text } from './text.js';

/**
 * What the requester sees of their request: what they sent and its status.
 * Only what the requester may see goes here; notes never do. Below the
 * request are its messages and the box to write one (`messages.tsx`);
 * `refused` is a message that was just refused, to show it again.
 */
export function RequestPage(props: {
  lang: Language;
  settings: Settings;
  request: RequestRow;
  messages: Message[];
  refused?: RefusedMessage;
}) {
  const { lang, settings, request } = props;
  const t = text[lang];
  const topic = settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;

  return (
    <div class="request-page">
      <h1>{t.title}</h1>
      <p class="request-status">
        {t.status}: <strong>{statusText[lang][request.status]}</strong>
        {request.confirmed_at && (
          <>
            <br />
            <span class="hint">{t.confirmed(dayInTallinn(request.confirmed_at))}</span>
          </>
        )}
      </p>

      <dl class="request-details">
        <dt>{t.name}</dt>
        <dd>{request.requester_name}</dd>
        <dt>{t.topic}</dt>
        <dd>{topic}</dd>
        <dt>{t.priority}</dt>
        <dd>{priorityText[lang][request.priority].name}</dd>
        <dt>{t.description}</dt>
        <dd class="request-description">{request.description}</dd>
      </dl>

      <RequestPageMessages lang={lang} request={request} messages={props.messages} refused={props.refused} />

      <p class="hint">{t.keepLink}</p>
    </div>
  );
}

/** The calendar day of a moment in Estonia: every time the app shows is Tallinn's. */
function dayInTallinn(moment: Date): { day: number; month: number; year: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Tallinn',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  }).formatToParts(moment);
  const part = (type: string) => Number(parts.find((each) => each.type === type)?.value);
  return { day: part('day'), month: part('month'), year: part('year') };
}
