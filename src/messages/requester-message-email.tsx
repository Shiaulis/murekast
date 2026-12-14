import { findAccount, type Account } from '../accounts/accounts.js';
import { activeOperators } from '../accounts/operators.js';
import type { AppDeps } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import { replyToFor } from '../reply-by-email/reply-address.js';
import { requestViewUrl } from '../request-view/path.js';
import { priorityText, statusText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/**
 * The email about a message the requester wrote, to whoever should answer
 * it: the handler the request is assigned to, or every active operator
 * while it is New (never assigned, or unassigned). If the handler's account
 * has been deactivated, the operators get it instead, so the message is
 * not lost. Each in their account's language, with the priority in the
 * subject, the message itself and a link to the request in the staff
 * request view. `request` is the request after the message was saved.
 *
 * While replying by email is on, this is the one staff email whose reply
 * comes back: each reader gets their own reply address, and a reply
 * becomes their message to the requester. Every other staff email keeps
 * the operator as Reply-To, so an internal remark can't reach a requester.
 */
export async function sendRequesterMessageEmails(
  { db, clock, mailer, settings }: Pick<AppDeps, 'db' | 'clock' | 'mailer' | 'settings'>,
  request: RequestRow,
  message: { body: string; reopened: boolean },
): Promise<void> {
  const link = requestViewUrl(settings.baseUrl, request);
  for (const reader of await whoAnswers(db, request)) {
    const lang = reader.language;
    const t = text[lang];
    const priority = priorityText[lang][request.priority].name;
    const topic = settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;
    const replyTo = await replyToFor({ db, settings, clock }, request, reader);

    await mailer.send({
      to: reader.email,
      subject: t.toStaffSubject(priority, topic),
      language: lang,
      replyTo,
      body: (
        <div>
          <p>{t.toStaffIntro(request.requester_name)}</p>
          <p style="white-space:pre-wrap;padding-left:12px;border-left:3px solid #c8c8c8">{message.body}</p>
          {message.reopened && <p>{t.toStaffReopened(statusText[lang][request.status])}</p>}
          {replyTo && <p>{t.toStaffReplyByEmail}</p>}
          <p>
            <a href={link} style={emailButtonStyle}>
              {t.toStaffButton}
            </a>
          </p>
          <p>{settings.organisationName}</p>
        </div>
      ),
    });
  }
}

/** The active handler holding the request, or else every active operator. */
async function whoAnswers(db: AppDeps['db'], request: Pick<RequestRow, 'handler_id'>): Promise<Account[]> {
  const handler = request.handler_id === null ? undefined : await findAccount(db, request.handler_id);
  return handler?.active ? [handler] : activeOperators(db);
}
