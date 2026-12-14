import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    title: 'Minu profiil',
    displayName: 'Nimi',
    displayNameHint: 'Selle nimega allkirjastatakse sinu sõnumid pöördujatele.',
    language: 'Keel',
    languageHint: 'Rakenduse ja sulle saadetavate kirjade keel.',
    save: 'Salvesta',
    saved: 'Salvestatud.',
    email: 'Sisselogimise e-posti aadress',
    emailNote: 'Sisselogimise e-posti aadressi saab muuta ainult operaator.',
    devicesTitle: 'Seadmed',
    devicesBody: 'Logib sind välja kõigis teistes seadmetes. Selles seadmes jääd sisse logituks.',
    signOutEverywhere: 'Logi välja kõigis teistes seadmetes',
    signedOutEverywhere: 'Oled nüüd välja logitud kõigis teistes seadmetes.',
    errors: {
      displayName: 'Sisesta nimi.',
      language: 'Vali keel.',
    },
  },
  en: {
    title: 'My profile',
    displayName: 'Name',
    displayNameHint: 'Your messages to requesters are signed with this name.',
    language: 'Language',
    languageHint: 'The language of the app and of the emails sent to you.',
    save: 'Save',
    saved: 'Saved.',
    email: 'Sign-in email address',
    emailNote: 'Only an operator can change your sign-in email.',
    devicesTitle: 'Devices',
    devicesBody: 'Signs you out on every other device. You stay signed in on this one.',
    signOutEverywhere: 'Sign out on all other devices',
    signedOutEverywhere: 'You are now signed out on every other device.',
    errors: {
      displayName: 'Enter a name.',
      language: 'Choose a language.',
    },
  },
});
