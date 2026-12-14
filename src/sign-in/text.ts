import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    signInTitle: 'Sisselogimine töötajatele',
    signInIntro: 'Operaatoritele ja käsitlejatele. Saadame sulle e-postiga lingi, millega sisse logida.',
    emailLabel: 'E-posti aadress',
    emailInvalid: 'Sisesta kehtiv e-posti aadress.',
    sendLink: 'Saada sisselogimislink',
    noAccount: 'Saadad pöördumist? Selleks pole kontot vaja.',
    sendRequest: 'Saada pöördumine',

    checkEmailTitle: 'Vaata oma e-posti',
    checkEmailIf: 'Kui aadressiga ',
    checkEmailSent:
      ' on töötaja konto, saatsime sinna sisselogimislingi. Link kehtib 15 minutit ja seda saab kasutada ühe korra.',
    checkEmailNothing: 'Kas kirja pole mõne minuti pärast tulnud? Vaata rämpsposti kausta ja saada siis uuesti.',
    sendAgain: 'Saada uuesti',
    useAnotherAddress: 'Kasuta teist aadressi',

    confirmTitle: 'Logi sisse',
    confirmBody: (days: number) =>
      `Vajuta nuppu, et selles seadmes sisse logida. Jääd sisselogituks ${days} päevaks.`,
    confirmButton: 'Logi sisse',

    linkDeadTitle: 'See link ei kehti enam',
    linkDeadBody: 'Sisselogimislink kehtib 15 minutit ja seda saab kasutada ühe korra.',
    askForNewLink: 'Küsi uus link',

    emailSubject: (organisation: string) => `Sisselogimislink: ${organisation}`,
    emailGreeting: (name: string) => `Tere, ${name}!`,
    emailBody:
      'Sisselogimiseks vajuta allolevat linki. Link kehtib 15 minutit ja seda saab kasutada ühe korra.',
    emailButton: 'Logi sisse',
    emailIgnore: 'Kui sa linki ei küsinud, võid selle kirja tähelepanuta jätta.',

    staffTitle: 'Oled sisse logitud',
    signedInAs: (name: string, email: string) => `Oled sisse logitud: ${name} (${email}).`,
    signOut: 'Logi välja',
    profile: 'Minu profiil',
    accounts: 'Kontod',
  },
  en: {
    signInTitle: 'Staff sign-in',
    signInIntro: 'For operators and handlers. We email you a link that signs you in.',
    emailLabel: 'Email address',
    emailInvalid: 'Enter a valid email address.',
    sendLink: 'Send sign-in link',
    noAccount: "Sending a request? You don't need an account.",
    sendRequest: 'Send a request',

    checkEmailTitle: 'Check your email',
    checkEmailIf: 'If ',
    checkEmailSent:
      ' belongs to a staff account, we have sent a sign-in link to it. The link works for 15 minutes and can be used once.',
    checkEmailNothing: 'Nothing after a few minutes? Look in your spam folder, then send it again.',
    sendAgain: 'Send again',
    useAnotherAddress: 'Use another address',

    confirmTitle: 'Sign in',
    confirmBody: (days: number) => `Press the button to sign in on this device. You stay signed in for ${days} days.`,
    confirmButton: 'Sign in',

    linkDeadTitle: 'This link no longer works',
    linkDeadBody: 'A sign-in link works for 15 minutes and can be used once.',
    askForNewLink: 'Ask for a new link',

    emailSubject: (organisation: string) => `Sign-in link: ${organisation}`,
    emailGreeting: (name: string) => `Hello, ${name}!`,
    emailBody: 'Use the link below to sign in. It works for 15 minutes and can be used once.',
    emailButton: 'Sign in',
    emailIgnore: 'If you did not ask for this link, you can ignore this email.',

    staffTitle: 'You are signed in',
    signedInAs: (name: string, email: string) => `You are signed in as ${name} (${email}).`,
    signOut: 'Sign out',
    profile: 'My profile',
    accounts: 'Accounts',
  },
});
