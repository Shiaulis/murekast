import type { Language } from '../i18n.js';
import { messageMaxLength, newestMessageId, type Message } from '../requests/messages.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/** Where the request page's message form posts: under the page's own secret address. */
export function requestPageMessagesPath(request: Pick<RequestRow, 'page_secret'>): string {
  return `/r/${request.page_secret}/messages`;
}

/** What the requester typed and why it was refused, to show the form again. */
export interface RefusedMessage {
  message: string;
  why: 'empty' | 'too long';
}

/**
 * On the request page: every message on the request, oldest first, each
 * with who wrote it and when, then the box to write one. A staff message
 * shows the name it was signed with, never who typed it. Notes are not
 * messages and are never loaded here.
 */
export function RequestPageMessages(props: {
  lang: Language;
  request: Pick<RequestRow, 'page_secret' | 'requester_name'>;
  messages: Message[];
  refused?: RefusedMessage;
}) {
  const { lang, request, messages, refused } = props;
  const t = text[lang];
  return (
    <div class="request-page-messages" id="messages">
      <h2>{t.messages}</h2>
      {messages.length === 0 ? (
        <p class="hint">{t.noMessages}</p>
      ) : (
        <ol class="request-messages-list">
          {messages.map((message) => (
            <li class={`request-message ${message.from.who === 'requester' ? 'from-requester' : 'from-staff'}`}>
              <p class="request-message-meta">
                <strong>{message.from.who === 'requester' ? t.you(request.requester_name) : message.from.signedAs}</strong>{' '}
                <span class="hint">{t.messageAt(momentInTallinn(message.writtenAt))}</span>
              </p>
              <p class="request-message-body">{message.body}</p>
            </li>
          ))}
        </ol>
      )}

      <form method="post" action={requestPageMessagesPath(request)} class="request-message-form">
        <input type="hidden" name="after" value={newestMessageId(messages)} />
        {refused && (
          <p class="error" role="alert">
            {refused.why === 'empty' ? t.messageEmpty : t.messageTooLong(messageMaxLength)}
          </p>
        )}
        <div class="field">
          <label for="message">{t.writeMessage}</label>
          <textarea id="message" name="message" rows={4} maxlength={messageMaxLength} required>
            {refused?.message ?? ''}
          </textarea>
        </div>
        <button type="submit">{t.sendMessage}</button>
      </form>
    </div>
  );
}

/** A moment as it reads in Estonia: every time the app shows is Tallinn's. */
function momentInTallinn(moment: Date): { day: number; month: number; year: number; time: string } {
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
  return { day: Number(part('day')), month: Number(part('month')), year: Number(part('year')), time: `${part('hour')}:${part('minute')}` };
}
