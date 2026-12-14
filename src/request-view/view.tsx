import { actionParts } from './actions.js';
import { attachmentParts } from './attachments.js';
import { conversationParts } from './conversation.js';
import { RequestDetails } from './details.js';
import type { RequestViewProps } from './part.js';
import { ViewSection } from './section.js';
import { text } from './text.js';

/**
 * The staff request view of one request: what the requester sent, then
 * separate areas for actions, the conversation and attachments. Later
 * tickets add a part to an area (`actions.ts`, `conversation.ts`,
 * `attachments.ts`) rather than editing this page. `returnedToTriage`
 * shows, once, that a status change sent the request back to the triage
 * list because its handler is no longer active.
 */
export function RequestView(props: RequestViewProps & { returnedToTriage?: boolean }) {
  const t = text[props.lang];
  return (
    <div class="request-view">
      <h1>{t.title(props.request.requester_name)}</h1>
      {props.returnedToTriage && (
        <p class="notice" role="status">
          {t.returnedToTriage}
        </p>
      )}
      <RequestDetails {...props} />
      <ViewSection name="actions" title={t.actions} parts={actionParts} view={props} />
      <ViewSection name="attachments" title={t.attachments} parts={attachmentParts} view={props} />
      <ViewSection name="conversation" title={t.conversation} parts={conversationParts} view={props} />
    </div>
  );
}
