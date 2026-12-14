import { defineText } from '../i18n.js';

const etMonths = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A day, as `{ day, month, year }` with the month counted from 1. */
type Day = { day: number; month: number; year: number };

/** A day and the time on it, as `hh:mm`. */
type Moment = Day & { time: string };

export const text = defineText({
  et: {
    title: 'Sinu pöördumine',
    status: 'Olek',
    confirmed: (on: Day) => `Kinnitatud ${on.day}. ${etMonths[on.month - 1]} ${on.year}`,
    name: 'Nimi',
    topic: 'Teema',
    priority: 'Prioriteet',
    description: 'Mis on lahti',
    keepLink: 'Hoia meie e-kiri alles: selle lingiga jõuad alati sellele lehele tagasi.',
    messages: 'Sõnumid',
    noMessages: 'Sõnumeid veel pole.',
    you: (name: string) => `${name} (sina)`,
    messageAt: (at: Moment) => `${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,
    writeMessage: 'Kirjuta sõnum',
    sendMessage: 'Saada sõnum',
    messageEmpty: 'Sõnum on tühi: kirjuta midagi.',
    messageTooLong: (max: number) => `Sõnum on liiga pikk: kuni ${max} märki.`,
    notFoundTitle: 'Lehte ei leitud',
    notFoundBody: 'Seda pöördumist ei leitud. Kontrolli, et link on täpselt sama mis e-kirjas.',
  },
  en: {
    title: 'Your request',
    status: 'Status',
    confirmed: (on: Day) => `Confirmed ${on.day} ${enMonths[on.month - 1]} ${on.year}`,
    name: 'Name',
    topic: 'Topic',
    priority: 'Priority',
    description: 'What’s wrong',
    keepLink: 'Keep our email: its link always brings you back to this page.',
    messages: 'Messages',
    noMessages: 'No messages yet.',
    you: (name: string) => `${name} (you)`,
    messageAt: (at: Moment) => `${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,
    writeMessage: 'Write a message',
    sendMessage: 'Send message',
    messageEmpty: 'The message is empty: write something.',
    messageTooLong: (max: number) => `The message is too long: at most ${max} characters.`,
    notFoundTitle: 'Page not found',
    notFoundBody: 'This request was not found. Check that the link is exactly the one in the email.',
  },
});
