import type { AppDeps } from '../app.js';
import { replyToFor } from '../reply-by-email/reply-address.js';
import { greeting, OpenYourRequest } from '../requester-email/open-your-request.js';
import { priorityText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/**
 * The short email to the requester when their request enters Done, in the
 * request's language, with the priority in the subject. The note saying why
 * is internal and is never in it. It is sent each time the request enters
 * Done, so a request moved back and marked Done again sends it again.
 */
export async function sendDoneEmail(
  { db, clock, mailer, settings }: Pick<AppDeps, 'db' | 'clock' | 'mailer' | 'settings'>,
  request: RequestRow,
): Promise<void> {
  const lang = request.language;
  const t = text[lang];
  const priority = priorityText[lang][request.priority].name;
  const topic = settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;
  // When replying by email is on, the requester's reply comes back as a message.
  const replyTo = await replyToFor({ db, settings, clock }, request, 'requester');

  await mailer.send({
    to: request.requester_email,
    subject: t.doneSubject(priority),
    language: lang,
    replyTo,
    body: (
      <div>
        <p>{greeting(lang, request.requester_name)}</p>
        <p>{t.doneBody}</p>
        <p>
          <strong>{t.topic}:</strong> {topic}
        </p>
        <OpenYourRequest baseUrl={settings.baseUrl} request={request} replyByEmail={replyTo !== undefined} />
        <p>{settings.organisationName}</p>
      </div>
    ),
  });
}
