import type { Child } from 'hono/jsx';
import type { Language } from '../i18n.js';
import { inTallinn } from './details.js';
import { conversationText } from './conversation-text.js';

/**
 * What can be written on a request. A note is internal: only handlers and
 * operators see it. A message is seen by the requester too.
 */
export type ConversationKind = 'note' | 'message';

/**
 * One thing written on a request, as the staff request view shows it: its
 * kind as a label and a class (`conversation-entry note`, `... message`),
 * so the two never look alike, then the author, the time and the text.
 * Notes use it; messages use it with `kind="message"`.
 */
export function ConversationEntry(props: {
  kind: ConversationKind;
  author: string;
  at: Date;
  body: string;
  lang: Language;
  /** Shown below the text: for a message that came by email, its images and original email. */
  children?: Child;
}) {
  const t = conversationText[props.lang];
  const at = inTallinn(props.at);
  return (
    <li class={`conversation-entry ${props.kind}`}>
      <p class="conversation-meta">
        <span class="conversation-kind">{t.kind[props.kind]}</span> <strong class="conversation-author">{props.author}</strong>{' '}
        <span class="hint conversation-time">{t.at(at)}</span>
      </p>
      <p class="conversation-body">{props.body}</p>
      {props.children}
    </li>
  );
}
