import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    title: 'Triaažinimekiri',
    /** The link on the staff page. */
    link: 'Triaažinimekiri',
    newTitle: 'Uued',
    newEmpty: 'Uusi pöördumisi pole.',
    requester: 'Pöörduja',
    topic: 'Teema',
    priority: 'Prioriteet',
    waited: 'Oodanud',
    days: (n: number) => (n === 1 ? '1 päev' : `${n} päeva`),
  },
  en: {
    title: 'Triage list',
    link: 'Triage list',
    newTitle: 'New',
    newEmpty: 'No new requests.',
    requester: 'Requester',
    topic: 'Topic',
    priority: 'Priority',
    waited: 'Waited',
    days: (n: number) => (n === 1 ? '1 day' : `${n} days`),
  },
});
