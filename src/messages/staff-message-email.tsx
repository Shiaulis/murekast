import type { AppDeps } from '../app.js';
import { replyToFor } from '../reply-by-email/reply-address.js';
import { greeting, OpenYourRequest } from '../requester-email/open-your-request.js';
import { priorityText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/**
 * The email to the requester about a message from whoever holds their
 * request: to the request's confirmed address, in the request's language,
 * with the priority in the subject. It carries the message itself, signed
 * with the holder's display name, and ends with the "Open your request"
 * button and the line asking them to use it rather than Reply. The message
 * is the handler's text: JSX escapes it, and its line breaks are kept.
 */
export async function sendStaffMessageEmail(
  { db, clock, mailer, settings }: Pick<AppDeps, 'db' | 'clock' | 'mailer' | 'settings'>,
  request: RequestRow,
  message: { body: string; signedAs: string },
): Promise<void> {
  const lang = request.language;
  const t = text[lang];
  // When replying by email is on, the requester's reply comes back as a message.
  const replyTo = await replyToFor({ db, settings, clock }, request, 'requester');

  await mailer.send({
    to: request.requester_email,
    subject: t.toRequesterSubject(priorityText[lang][request.priority].name),
    language: lang,
    replyTo,
    body: (
      <div>
        <p>{greeting(lang, request.requester_name)}</p>
        <p>{t.toRequesterIntro(message.signedAs)}</p>
        <p style="white-space:pre-wrap;padding-left:12px;border-left:3px solid #c8c8c8">{message.body}</p>
        <OpenYourRequest baseUrl={settings.baseUrl} request={request} replyByEmail={replyTo !== undefined} />
        <p>{settings.organisationName}</p>
      </div>
    ),
  });
}
