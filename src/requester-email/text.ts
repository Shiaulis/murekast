import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    greeting: (name: string) => `Tere, ${name}!`,
    button: 'Ava oma pöördumine',
    useTheButton: 'Kui tahad meile kirjutada, kasuta nuppu: ära vasta sellele kirjale.',
    replyOrButton: 'Kui tahad meile kirjutada, vasta sellele kirjale või kasuta nuppu.',
  },
  en: {
    greeting: (name: string) => `Hello ${name},`,
    button: 'Open your request',
    useTheButton: 'To write to us, use the button rather than Reply.',
    replyOrButton: 'To write to us, reply to this email, or use the button.',
  },
});
