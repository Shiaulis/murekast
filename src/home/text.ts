import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    title: 'Abi ja ideed',
    intro: 'Küsi abi, saada idee või tagasisidet.',
    sendRequest: 'Saada pöördumine',
    howItWorks: 'Kuidas see käib',
    steps: [
      { title: 'Saada pöördumine', text: 'Vali teema, kirjuta, millest on jutt, ja lisa vajadusel pilt.' },
      { title: 'Kinnita oma e-post', text: 'Klõpsa lingil, mille sulle saadame.' },
      { title: 'Võtame selle ette', text: 'Keegi meist tegeleb sellega ja kirjutab sulle.' },
      { title: 'Jälgi seda igal ajal', text: 'Igas kirjas on link sinu pöördumise lehele.' },
    ],
    staffSignIn: 'Sisselogimine töötajatele',
  },
  en: {
    title: 'Help and ideas',
    intro: 'Ask for help, or send an idea or feedback.',
    sendRequest: 'Send a request',
    howItWorks: 'How it works',
    steps: [
      { title: 'Send a request', text: 'Pick a topic, describe it, and add a picture if it helps.' },
      { title: 'Confirm your email', text: 'Click the link we send you.' },
      { title: 'We take it on', text: 'One of us works on it and writes back to you.' },
      { title: 'Follow it any time', text: 'Every email has a link to your request page.' },
    ],
    staffSignIn: 'Staff sign-in',
  },
});
