import { activeOperators } from '../accounts/operators.js';
import type { AppDeps } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import { defineText } from '../i18n.js';
import { requestViewUrl } from '../request-view/path.js';
import { priorityText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';

const text = defineText({
  et: {
    subject: (priority: string, topic: string) => `Uus pöördumine [${priority}]: ${topic}`,
    intro: 'Saabus uus kinnitatud pöördumine. See ootab sinu triaažinimekirjas.',
    button: 'Ava pöördumine',
    name: 'Nimi',
    topic: 'Teema',
    priority: 'Prioriteet',
    description: 'Mis on lahti',
  },
  en: {
    subject: (priority: string, topic: string) => `New request [${priority}]: ${topic}`,
    intro: 'A new confirmed request has arrived. It is waiting in your triage list.',
    button: 'Open the request',
    name: 'Name',
    topic: 'Topic',
    priority: 'Priority',
    description: 'What’s wrong',
  },
});

/**
 * The email to the operators about a request that just became New: one to
 * every active operator, each in their account's language, with the priority
 * in the subject and a link to the request view.
 */
export async function sendNewRequestEmails(
  { db, mailer, settings }: Pick<AppDeps, 'db' | 'mailer' | 'settings'>,
  request: RequestRow,
): Promise<void> {
  const link = requestViewUrl(settings.baseUrl, request);
  for (const operator of await activeOperators(db)) {
    const lang = operator.language;
    const t = text[lang];
    const priority = priorityText[lang][request.priority].name;
    const topic = settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;

    await mailer.send({
      to: operator.email,
      subject: t.subject(priority, topic),
      language: lang,
      body: (
        <div>
          <p>{t.intro}</p>
          <p>
            <a href={link} style={emailButtonStyle}>
              {t.button}
            </a>
          </p>
          <p>
            <strong>{t.name}:</strong> {request.requester_name}
            <br />
            <strong>{t.topic}:</strong> {topic}
            <br />
            <strong>{t.priority}:</strong> {priority}
          </p>
          <p>
            <strong>{t.description}:</strong>
          </p>
          <p style="white-space:pre-wrap">{request.description}</p>
          <p>{settings.organisationName}</p>
        </div>
      ),
    });
  }
}
