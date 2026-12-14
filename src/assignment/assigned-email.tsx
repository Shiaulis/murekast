import type { AppDeps } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import type { Language } from '../i18n.js';
import { requestViewUrl } from '../request-view/path.js';
import { priorityText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/**
 * The email to a handler about a request that was just assigned to them: in
 * their account's language, with the priority in the subject and a link to
 * the request in the staff request view. An operator who assigns a request
 * to themselves gets it too, so every assigned request is in the mailbox.
 */
export async function sendAssignedEmail(
  { mailer, settings }: Pick<AppDeps, 'mailer' | 'settings'>,
  request: RequestRow,
  handler: { email: string; language: Language },
): Promise<void> {
  const lang = handler.language;
  const t = text[lang];
  const priority = priorityText[lang][request.priority].name;
  const topic = settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;

  await mailer.send({
    to: handler.email,
    subject: t.emailSubject(priority, topic),
    language: lang,
    body: (
      <div>
        <p>{t.emailIntro}</p>
        <p>
          <a href={requestViewUrl(settings.baseUrl, request)} style={emailButtonStyle}>
            {t.emailButton}
          </a>
        </p>
        <p>
          <strong>{t.emailName}:</strong> {request.requester_name}
          <br />
          <strong>{t.topic}:</strong> {topic}
          <br />
          <strong>{t.priority}:</strong> {priority}
        </p>
        <p>
          <strong>{t.emailDescription}:</strong>
        </p>
        <p style="white-space:pre-wrap">{request.description}</p>
        <p>{settings.organisationName}</p>
      </div>
    ),
  });
}
