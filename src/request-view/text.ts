import { defineText } from '../i18n.js';

const etMonths = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A moment in Tallinn: the day, with the month counted from 1, and the time as `hh:mm`. */
export type Moment = { day: number; month: number; year: number; time: string };

export const text = defineText({
  et: {
    title: (name: string) => `Pöördumine: ${name}`,
    status: 'Olek',
    sent: (at: Moment) => `Saadetud ${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,
    confirmed: (at: Moment) => `Kinnitatud ${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,
    name: 'Nimi',
    email: 'E-post',
    topic: 'Teema',
    priority: 'Prioriteet',
    language: 'Pöördumise keel',
    description: 'Mis on lahti',
    actions: 'Tegevused',
    conversation: 'Sõnumid ja märkused',
    attachments: 'Manused',
    notFoundTitle: 'Pöördumist ei leitud',
    notFoundBody: 'Sellist pöördumist ei ole või sul pole sellele ligipääsu.',
    returnedToTriage: 'Selle pöördumise käsitleja pole enam aktiivne, nii et see on tagasi triaažinimekirjas.',
  },
  en: {
    title: (name: string) => `Request: ${name}`,
    status: 'Status',
    sent: (at: Moment) => `Sent ${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,
    confirmed: (at: Moment) => `Confirmed ${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,
    name: 'Name',
    email: 'Email',
    topic: 'Topic',
    priority: 'Priority',
    language: 'Language of the request',
    description: 'What’s wrong',
    actions: 'Actions',
    conversation: 'Messages and notes',
    attachments: 'Attachments',
    notFoundTitle: 'Request not found',
    notFoundBody: 'There is no such request, or you cannot open it.',
    returnedToTriage: 'Its handler is no longer active, so the request is back on the triage list.',
  },
});
