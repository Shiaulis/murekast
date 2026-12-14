import { defineText, type Language } from '../i18n.js';

export const text = defineText({
  et: {
    chooseLanguage: 'Keel',
    staffMenu: 'Menüü',
    staffHome: 'Avaleht',
    board: 'Tahvel',
    triage: 'Triaažinimekiri',
    accounts: 'Kontod',
    profile: 'Minu profiil',
    signOut: 'Logi välja',
  },
  en: {
    chooseLanguage: 'Language',
    staffMenu: 'Menu',
    staffHome: 'Home',
    board: 'Board',
    triage: 'Triage list',
    accounts: 'Accounts',
    profile: 'My profile',
    signOut: 'Sign out',
  },
});

/** Each language's own name, shown the same whatever the page's language. */
export const languageNames: Record<Language, string> = {
  et: 'Eesti',
  en: 'English',
};
