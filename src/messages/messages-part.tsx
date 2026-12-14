import { findAccount } from '../accounts/accounts.js';
import type { Language } from '../i18n.js';
import { ConversationEntry } from '../request-view/conversation-entry.js';
import type { RequestViewProps } from '../request-view/part.js';
import { FromEmailExtras } from '../reply-by-email/from-email.js';
import { messagesFromEmail } from '../reply-by-email/store.js';
import { mayWriteMessage, messageMaxLength, messagesOf, newestMessageId, signerOf, type Message } from '../requests/messages.js';
import type { RequestRow } from '../requests/tables.js';
import { messagesPath } from './paths.js';
import { text } from './text.js';

/**
 * In the request view's conversation: the messages between the requester
 * and whoever holds the request, oldest first, then the form to write one.
 * Each is drawn with `ConversationEntry` as a message, so its label tells
 * it apart from a note. A staff message shows who wrote it, and the name
 * the requester sees when that is someone else's.
 */
export async function RequestMessages({ deps, request, account, lang }: RequestViewProps) {
  const t = text[lang];
  const messages = await messagesOf(deps.db, request.id);
  const fromEmail = await messagesFromEmail(deps.db, request.id);
  const mayWrite = mayWriteMessage(account, request);
  const signer = mayWrite ? signerOf(account, request) : account.id;
  const signerName = signer === account.id ? undefined : (await findAccount(deps.db, signer))?.displayName;
  return (
    <div class="request-messages" id="messages">
      <h3>{t.messages}</h3>
      <p class="hint">{t.seenByRequester}</p>
      {messages.length === 0 ? (
        <p class="hint">{t.none}</p>
      ) : (
        <ol class="conversation">
          {messages.map((message) => (
            <ConversationEntry kind="message" author={writerOf(message, request, lang)} at={message.writtenAt} body={message.body} lang={lang}>
              {fromEmail.has(message.id) && <FromEmailExtras request={request} fromEmail={fromEmail.get(message.id)!} lang={lang} />}
            </ConversationEntry>
          ))}
        </ol>
      )}
      {mayWrite && <MessageForm request={request} lang={lang} after={newestMessageId(messages)} signedAs={signerName} />}
    </div>
  );
}

function writerOf(message: Message, request: Pick<RequestRow, 'requester_name'>, lang: Language): string {
  const t = text[lang];
  if (message.from.who === 'requester') return t.requester(request.requester_name);
  const { author, signedAs } = message.from;
  return author === signedAs ? author : t.signedAs(author, signedAs);
}

/**
 * The form to write a message to the requester. `after` is the newest
 * message when the form was shown, so the same form sent twice is saved
 * once. After a refusal it is shown again with what was typed, and why.
 */
export function MessageForm(props: {
  request: Pick<RequestRow, 'id'>;
  lang: Language;
  after: string;
  /** The name the requester will see, when it is not the writer's own. */
  signedAs?: string;
  message?: string;
  error?: string;
}) {
  const t = text[props.lang];
  return (
    <form method="post" action={messagesPath(props.request)} class="message-form">
      <input type="hidden" name="after" value={props.after} />
      {props.error && (
        <p class="error" role="alert">
          {props.error}
        </p>
      )}
      <div class="field">
        <label for="message">{t.message}</label>
        <textarea id="message" name="message" rows={4} maxlength={messageMaxLength} required>
          {props.message ?? ''}
        </textarea>
        {props.signedAs && <p class="hint">{t.willBeSignedAs(props.signedAs)}</p>}
      </div>
      <button type="submit">{t.send}</button>
    </form>
  );
}
