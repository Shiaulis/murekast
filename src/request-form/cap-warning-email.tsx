import { activeOperators } from '../accounts/operators.js';
import type { AppDeps } from '../app.js';
import { emailButtonStyle } from '../email-button.js';
import { defineText } from '../i18n.js';

const text = defineText({
  et: {
    subject: 'Tänased kinnituskirjad on otsas',
    reached: (cap: number) =>
      `Täna on pöördumise vormist saadetud ${cap} kinnituskirja: see on päevane piir. Kuni südaööni salvestatakse uued pöördumised kinnituskirjata ja need ootavad triaažinimekirja jaotises Kinnitamata.`,
    why: 'Nii palju pöördumisi ühe päevaga võib tähendada, et vormi kaudu saadetakse rämpsposti. Vaata jaotis Kinnitamata üle: kinnita käsitsi need, mille saatjat tead, ja kustuta rämpspost.',
    button: 'Ava triaažinimekiri',
    once: 'Seda kirja saadetakse ühe korra päevas. Piiri saab muuta seadega CONFIRMATION_EMAILS_PER_DAY.',
  },
  en: {
    subject: 'Today’s confirmation emails are used up',
    reached: (cap: number) =>
      `The request form has sent ${cap} confirmation emails today: that is the daily limit. Until midnight, new requests are saved without a confirmation email and wait in the Unconfirmed section of the triage list.`,
    why: 'That many requests in one day can mean spam is coming through the form. Look through the Unconfirmed section: confirm by hand the ones whose sender you know, and delete spam.',
    button: 'Open the triage list',
    once: 'This email is sent once a day. The limit is the CONFIRMATION_EMAILS_PER_DAY setting.',
  },
});

/**
 * The warning that the daily cap on confirmation emails was reached:
 * one email to every active operator, each in their account's language.
 * Sent only the first time on a day (`firstCapWarningToday()`).
 */
export async function sendCapWarningEmails({ db, mailer, settings }: Pick<AppDeps, 'db' | 'mailer' | 'settings'>): Promise<void> {
  const link = `${settings.baseUrl}/triage#unconfirmed`;
  for (const operator of await activeOperators(db)) {
    const t = text[operator.language];
    await mailer.send({
      to: operator.email,
      subject: t.subject,
      language: operator.language,
      body: (
        <div>
          <p>{t.reached(settings.confirmationEmailsPerDay)}</p>
          <p>{t.why}</p>
          <p>
            <a href={link} style={emailButtonStyle}>
              {t.button}
            </a>
          </p>
          <p>{t.once}</p>
          <p>{settings.organisationName}</p>
        </div>
      ),
    });
  }
}
