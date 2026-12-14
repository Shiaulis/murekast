import { defineText } from '../i18n.js';
import type { Role } from '../accounts/accounts.js';

export const text = defineText({
  et: {
    title: 'Kontod',
    intro: 'Operaatorid ja käsitlejad. Uus inimene logib sisse tavalise sisselogimislingiga: kontot luues talle kirja ei saadeta.',
    name: 'Nimi',
    email: 'E-posti aadress',
    role: 'Roll',
    language: 'Keel',
    roles: { operator: 'Operaator', handler: 'Käsitleja' } satisfies Record<Role, string>,
    deactivated: 'Deaktiveeritud',

    newAccount: 'Uus konto',
    create: 'Loo konto',
    fixErrors: 'Paranda allolevad vead.',

    accountTitle: (name: string) => `Konto: ${name}`,
    backToList: 'Kõik kontod',
    save: 'Salvesta',
    emailHint: 'Selle aadressiga logib inimene sisse. Seda saab muuta ainult operaator.',
    deactivateTitle: 'Deaktiveeri',
    deactivateBody:
      'Deaktiveeritud konto ei saa enam sisse logida ja kõik selle seansid lõpevad kohe. Selle pöördumised, mis pole tehtud, lähevad tagasi triaažinimekirja, et saaksid need uuesti määrata. Nimi jääb alles kõigele, mida see konto tegi.',
    deactivate: 'Deaktiveeri konto',
    deactivatedBody: 'See konto on deaktiveeritud: see ei saa sisse logida.',

    errors: {
      email: 'Sisesta kehtiv e-posti aadress.',
      emailTaken: 'Selle e-posti aadressiga konto on juba olemas (ka deaktiveeritud konto aadress on kinni).',
      displayName: 'Sisesta nimi.',
      role: 'Vali roll.',
      language: 'Vali keel.',
      lastOperator: 'Seda ei saa teha: see on viimane aktiivne operaator. Määra enne teine operaator.',
    },
  },
  en: {
    title: 'Accounts',
    intro: 'Operators and handlers. A new person signs in with the usual sign-in link: no email is sent when the account is created.',
    name: 'Name',
    email: 'Email address',
    role: 'Role',
    language: 'Language',
    roles: { operator: 'Operator', handler: 'Handler' },
    deactivated: 'Deactivated',

    newAccount: 'New account',
    create: 'Create the account',
    fixErrors: 'Please fix the errors below.',

    accountTitle: (name: string) => `Account: ${name}`,
    backToList: 'All accounts',
    save: 'Save',
    emailHint: 'The person signs in with this address. Only an operator can change it.',
    deactivateTitle: 'Deactivate',
    deactivateBody:
      'A deactivated account can no longer sign in, and every session it has ends at once. Its requests that are not Done go back to the triage list for you to assign again. Its name stays on everything it did.',
    deactivate: 'Deactivate the account',
    deactivatedBody: 'This account is deactivated: it cannot sign in.',

    errors: {
      email: 'Enter a valid email address.',
      emailTaken: 'There is already an account with this email (a deactivated account keeps its address too).',
      displayName: 'Enter a name.',
      role: 'Choose a role.',
      language: 'Choose a language.',
      lastOperator: 'This cannot be done: this is the last active operator. Make someone else an operator first.',
    },
  },
});
