import { defineText } from '../i18n.js';
import type { RequestViewProps } from './part.js';

/** The stable key of the topic Email & accounts in the settings. Its name may differ per deployment. */
export const emailAccountsTopicKey = 'email-accounts';

const text = defineText({
  et: {
    reminder:
      'Enne parooli lähtestamist, konto muutmist või ligipääsu andmist kontrolli pöördujaga üle teise usaldusväärse kanali kaudu, näiteks helistades.',
  },
  en: {
    reminder:
      'Before any password reset, account change or access grant, check with the requester through a second trusted channel, such as a phone call.',
  },
});

/** In the request view's actions, on requests with the topic Email & accounts: the reminder to check with the requester first. */
export function EmailAccountsReminder({ request, lang }: RequestViewProps) {
  if (request.topic !== emailAccountsTopicKey) return null;
  return (
    <p class="request-action email-accounts-reminder" role="note">
      {text[lang].reminder}
    </p>
  );
}
