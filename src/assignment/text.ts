import { defineText } from '../i18n.js';
import type { Moment } from '../request-view/text.js';

const etMonths = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const text = defineText({
  et: {
    topic: 'Teema',
    priority: 'Prioriteet',
    save: 'Salvesta teema ja prioriteet',

    handler: 'Käsitleja',
    choose: 'Vali käsitleja',
    me: (name: string) => `${name} (mina)`,
    assign: 'Määra',
    assignHint: 'Käsitleja saab e-kirja ja pöördumine ilmub tema tahvlile.',
    unconfirmedHint: 'Kinnitamata pöördumist ei saa määrata.',
    assignedTo: (name: string) => `Käsitleja: ${name}`,
    assignedAt: (at: Moment) => `Määratud ${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,

    refusedTitle: 'Seda ei saanud teha',
    refusedUnconfirmed: 'Kinnitamata pöördumist ei saa määrata. Kinnita see enne käsitsi või oota, kuni pöörduja selle kinnitab.',
    refusedNotNew: 'See pöördumine on juba määratud.',
    refusedHandler: 'Vali käsitlejaks aktiivne konto.',
    refusedTopic: 'Vali teema nimekirjast.',
    refusedPriority: 'Vali prioriteet nimekirjast.',
    back: 'Tagasi pöördumise juurde',

    emailSubject: (priority: string, topic: string) => `Sulle määrati pöördumine [${priority}]: ${topic}`,
    emailIntro: 'Sulle määrati pöördumine. See on sinu tahvlil.',
    emailButton: 'Ava pöördumine',
    emailName: 'Nimi',
    emailDescription: 'Mis on lahti',
  },
  en: {
    topic: 'Topic',
    priority: 'Priority',
    save: 'Save topic and priority',

    handler: 'Handler',
    choose: 'Choose a handler',
    me: (name: string) => `${name} (me)`,
    assign: 'Assign',
    assignHint: 'The handler gets an email and the request appears on their board.',
    unconfirmedHint: 'An unconfirmed request cannot be assigned.',
    assignedTo: (name: string) => `Handler: ${name}`,
    assignedAt: (at: Moment) => `Assigned ${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,

    refusedTitle: 'That could not be done',
    refusedUnconfirmed: 'An unconfirmed request cannot be assigned. Confirm it by hand first, or wait until the requester confirms it.',
    refusedNotNew: 'This request is already assigned.',
    refusedHandler: 'Choose an active account as the handler.',
    refusedTopic: 'Choose a topic from the list.',
    refusedPriority: 'Choose a priority from the list.',
    back: 'Back to the request',

    emailSubject: (priority: string, topic: string) => `A request was assigned to you [${priority}]: ${topic}`,
    emailIntro: 'A request was assigned to you. It is on your board.',
    emailButton: 'Open the request',
    emailName: 'Name',
    emailDescription: 'What’s wrong',
  },
});
