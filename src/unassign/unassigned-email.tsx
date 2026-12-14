import type { Account } from '../accounts/accounts.js';
import { findAccount } from '../accounts/accounts.js';
import { activeOperators } from '../accounts/operators.js';
import type { AppDeps } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import { defineText } from '../i18n.js';
import { requestViewUrl } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';
import { priorityText } from '../requests/text.js';

const text = defineText({
  et: {
    subject: (priority: string, topic: string) => `Pöördumise määramine tühistati [${priority}]: ${topic}`,
    byHolder: (by: string) => `${by} tühistas oma pöördumise määramise.`,
    byOther: (by: string, holder: string) => `${by} tühistas pöördumise määramise, käsitleja oli ${holder}.`,
    waiting: 'Pöördumine ootab triaažinimekirjas, et keegi selle uuesti määraks.',
    button: 'Ava pöördumine',
    name: 'Nimi',
    topic: 'Teema',
    priority: 'Prioriteet',

    deactivatedSubject: (count: number, holder: string) => `Määramine tühistati ${count} pöördumisel: konto ${holder} deaktiveeriti`,
    deactivatedIntro: (by: string | undefined, holder: string) =>
      by ? `${by} deaktiveeris konto ${holder}.` : `Konto ${holder} deaktiveeriti.`,
    deactivatedWaiting: 'Nende pöördumiste määramine tühistati ja need ootavad triaažinimekirjas, et keegi need uuesti määraks:',
  },
  en: {
    subject: (priority: string, topic: string) => `A request was unassigned [${priority}]: ${topic}`,
    byHolder: (by: string) => `${by} unassigned their request.`,
    byOther: (by: string, holder: string) => `${by} unassigned the request; the handler was ${holder}.`,
    waiting: 'The request is waiting on the triage list to be assigned again.',
    button: 'Open the request',
    name: 'Name',
    topic: 'Topic',
    priority: 'Priority',

    deactivatedSubject: (count: number, holder: string) =>
      `${count} ${count === 1 ? 'request' : 'requests'} unassigned: the account of ${holder} was deactivated`,
    deactivatedIntro: (by: string | undefined, holder: string) =>
      by ? `${by} deactivated the account of ${holder}.` : `The account of ${holder} was deactivated.`,
    deactivatedWaiting: 'These requests were unassigned and are waiting on the triage list to be assigned again:',
  },
});

type Deps = Pick<AppDeps, 'db' | 'mailer' | 'settings'>;

/** Every active operator but the one who did it: who hears that a request was unassigned. */
async function otherOperators(db: Deps['db'], by: number | null): Promise<Account[]> {
  return (await activeOperators(db)).filter((operator) => operator.id !== by);
}

function topicName(settings: Deps['settings'], request: RequestRow, lang: Account['language']): string {
  return settings.topics.find((each) => each.key === request.topic)?.name[lang] ?? request.topic;
}

/**
 * A request was unassigned by hand: every other active operator gets an
 * email in their own language saying who unassigned it (and who held it,
 * when that was someone else), with a link to the request view. The one
 * who unassigned it gets none.
 */
export async function sendUnassignedEmails(
  { db, mailer, settings }: Deps,
  unassigned: { request: RequestRow; fromAccount: number; by: Pick<Account, 'id' | 'displayName'> },
): Promise<void> {
  const { request, by } = unassigned;
  const holder = unassigned.fromAccount === by.id ? undefined : (await findAccount(db, unassigned.fromAccount))?.displayName;
  const link = requestViewUrl(settings.baseUrl, request);
  for (const operator of await otherOperators(db, by.id)) {
    const lang = operator.language;
    const t = text[lang];
    const priority = priorityText[lang][request.priority].name;
    const topic = topicName(settings, request, lang);

    await mailer.send({
      to: operator.email,
      subject: t.subject(priority, topic),
      language: lang,
      body: (
        <div>
          <p>{holder === undefined ? t.byHolder(by.displayName) : t.byOther(by.displayName, holder)}</p>
          <p>{t.waiting}</p>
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
          <p>{settings.organisationName}</p>
        </div>
      ),
    });
  }
}

/**
 * An account was deactivated and its open requests unassigned: every
 * other active operator gets one email listing them, each with a link to
 * the request view. Nothing is sent when it held none.
 */
export async function sendDeactivationEmails(
  { db, mailer, settings }: Deps,
  deactivated: { requests: RequestRow[]; holder: string; by: number | null },
): Promise<void> {
  const { requests, holder } = deactivated;
  if (requests.length === 0) return;
  const by = deactivated.by === null ? undefined : (await findAccount(db, deactivated.by))?.displayName;
  for (const operator of await otherOperators(db, deactivated.by)) {
    const lang = operator.language;
    const t = text[lang];

    await mailer.send({
      to: operator.email,
      subject: t.deactivatedSubject(requests.length, holder),
      language: lang,
      body: (
        <div>
          <p>{t.deactivatedIntro(by, holder)}</p>
          <p>{t.deactivatedWaiting}</p>
          <ul>
            {requests.map((request) => (
              <li>
                <a href={requestViewUrl(settings.baseUrl, request)}>{request.requester_name}</a>: {topicName(settings, request, lang)} [
                {priorityText[lang][request.priority].name}]
              </li>
            ))}
          </ul>
          <p>{settings.organisationName}</p>
        </div>
      ),
    });
  }
}
