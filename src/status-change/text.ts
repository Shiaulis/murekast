import { defineText } from '../i18n.js';
import type { Moment } from '../request-view/text.js';

const etMonths = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const text = defineText({
  et: {
    status: 'Olek',
    note: 'Märkus',
    noteHint: 'Ainult käsitlejad ja operaatorid näevad seda. Olekuks „Tehtud“ on märkus kohustuslik: kirjuta, miks, ka siis, kui seda ei tehta.',
    change: 'Muuda olekut',
    doneHint: 'Kui olek saab „Tehtud“, saab pöörduja lühikese e-kirja. Muud olekumuutused talle kirja ei saada.',

    history: 'Oleku ajalugu',
    historyEntry: (at: Moment) => `${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,

    refusedTitle: 'Olekut ei muudetud',
    refusedNoteNeeded: 'Olekuks „Tehtud“ on vaja märkust: kirjuta, miks pöördumine on tehtud.',
    refusedTooLong: (max: number) => `Märkus on liiga pikk: kuni ${max} märki.`,
    refusedNoStatus: 'Vali olek nimekirjast.',
    refusedNotAssigned: 'Pöördumine pole veel kellelegi määratud, nii et selle olekut ei saa siin muuta.',
    back: 'Tagasi pöördumise juurde',

    topic: 'Teema',
    doneSubject: (priority: string) => `Sinu pöördumine on tehtud [${priority}]`,
    doneBody: 'Oleme sinu pöördumisega lõpule jõudnud. Pöördumise lehel näed selle olekut ja meie sõnumeid.',
  },
  en: {
    status: 'Status',
    note: 'Note',
    noteHint: 'Only handlers and operators see it. Done needs a note: say why, also when it won’t be done.',
    change: 'Change status',
    doneHint: 'When the status becomes Done, the requester gets a short email. Other status changes send them nothing.',

    history: 'Status history',
    historyEntry: (at: Moment) => `${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,

    refusedTitle: 'The status was not changed',
    refusedNoteNeeded: 'Done needs a note: say why the request is done.',
    refusedTooLong: (max: number) => `The note is too long: at most ${max} characters.`,
    refusedNoStatus: 'Choose a status from the list.',
    refusedNotAssigned: 'This request is not assigned to anyone yet, so its status can’t be changed here.',
    back: 'Back to the request',

    topic: 'Topic',
    doneSubject: (priority: string) => `Your request is done [${priority}]`,
    doneBody: 'We have finished working on your request. Your request page shows its status and our messages.',
  },
});
