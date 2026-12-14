import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    notes: 'Märkused',
    none: 'Märkusi pole.',
    internal: 'Märkusi näevad ainult käsitlejad ja operaatorid, pöörduja mitte kunagi.',
    note: 'Uus märkus',
    add: 'Lisa märkus',

    refusedTitle: 'Märkust ei lisatud',
    refusedEmpty: 'Märkus on tühi: kirjuta midagi.',
    refusedTooLong: (max: number) => `Märkus on liiga pikk: kuni ${max} märki.`,
    back: 'Tagasi pöördumise juurde',
  },
  en: {
    notes: 'Notes',
    none: 'No notes.',
    internal: 'Only handlers and operators see notes, never the requester.',
    note: 'New note',
    add: 'Add note',

    refusedTitle: 'The note was not added',
    refusedEmpty: 'The note is empty: write something.',
    refusedTooLong: (max: number) => `The note is too long: at most ${max} characters.`,
    back: 'Back to the request',
  },
});
