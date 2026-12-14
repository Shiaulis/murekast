import { defineText } from '../i18n.js';

export const text = defineText({
  et: {
    title: 'Tahvel',
    /** The link on the staff page. */
    link: 'Tahvel',
    introHandler: 'Sulle määratud pöördumised.',
    introOperator: 'Kõik määratud pöördumised, iga juures selle käsitleja.',
    empty: 'Siin pole pöördumisi.',
    waited: (n: number) => (n === 1 ? 'Oodanud 1 päev' : `Oodanud ${n} päeva`),
    handler: (name: string) => `Käsitleja: ${name}`,
  },
  en: {
    title: 'Board',
    link: 'Board',
    introHandler: 'The requests assigned to you.',
    introOperator: 'All assigned requests, each with its handler.',
    empty: 'No requests here.',
    waited: (n: number) => (n === 1 ? 'Waited 1 day' : `Waited ${n} days`),
    handler: (name: string) => `Handler: ${name}`,
  },
});
