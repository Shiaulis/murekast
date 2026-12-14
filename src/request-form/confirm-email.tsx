import type { AppDeps } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import { countConfirmationEmail } from './confirmation-limits.js';
import { defineText } from '../i18n.js';
import { requestPageUrl } from '../requests/lifecycle.js';
import { priorityText } from '../requests/text.js';
import type { RequestRow } from '../requests/tables.js';

const text = defineText({
  et: {
    subject: (priority: string) => `Kinnita oma pöördumine [${priority}]`,
    greeting: (name: string) => `Tere, ${name}!`,
    received: 'Saime sinu pöördumise kätte. Kinnita see allolevast nupust: nii teame, et see e-posti aadress on sinu. Enne kinnitamist ei hakka keegi pöördumisega tegelema.',
    button: 'Kinnita pöördumine',
    later: 'Sama nupp avab hiljem sinu pöördumise lehe, kus näed selle olekut ja vastuseid.',
    topic: 'Teema',
    priority: 'Prioriteet',
    description: 'Mis on lahti',
    noReply: 'Ära vasta sellele kirjale: kasuta nuppu. Kui sa seda pöördumist ei saatnud, jäta see kiri tähelepanuta.',
  },
  en: {
    subject: (priority: string) => `Confirm your request [${priority}]`,
    greeting: (name: string) => `Hello ${name},`,
    received: 'We received your request. Confirm it with the button below, so we know this email address is yours. Nobody starts on it before you confirm.',
    button: 'Confirm your request',
    later: 'The same button later opens your request page, where you see its status and our answers.',
    topic: 'Topic',
    priority: 'Priority',
    description: 'What’s wrong',
    noReply: 'Do not reply to this email: use the button. If you did not send this request, ignore this email.',
  },
});

/**
 * The "Confirm your request" email, in the language the request was sent in.
 * Records when it was sent and counts it against today's cap (`confirmation-limits.ts`).
 */
export async function sendConfirmRequestEmail(
  { db, clock, mailer, settings }: Pick<AppDeps, 'db' | 'clock' | 'mailer' | 'settings'>,
  request: RequestRow,
): Promise<void> {
  const lang = request.language;
  const t = text[lang];
  const priority = priorityText[lang][request.priority].name;
  const topic = settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;
  const link = requestPageUrl(settings.baseUrl, request);

  await mailer.send({
    to: request.requester_email,
    subject: t.subject(priority),
    language: lang,
    body: (
      <div>
        <p>{t.greeting(request.requester_name)}</p>
        <p>{t.received}</p>
        <p>
          <a href={link} style={emailButtonStyle}>
            {t.button}
          </a>
        </p>
        <p>{t.later}</p>
        <p>
          <strong>{t.topic}:</strong> {topic}
          <br />
          <strong>{t.priority}:</strong> {priority}
        </p>
        <p>
          <strong>{t.description}:</strong>
        </p>
        <p style="white-space:pre-wrap">{request.description}</p>
        <p>{t.noReply}</p>
        <p>{settings.organisationName}</p>
      </div>
    ),
  });
  await db.updateTable('requests').set({ confirmation_sent_at: clock.now() }).where('id', '=', request.id).execute();
  await countConfirmationEmail({ db, clock });
}
