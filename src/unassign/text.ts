import { defineText } from '../i18n.js';
import type { Moment } from '../request-view/text.js';

const etMonths = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const text = defineText({
  et: {
    title: 'Tühista määramine',
    hint: 'Pöördumine läheb tagasi triaažinimekirja ja kaob sinu tahvlilt. Operaatorid saavad selle kohta kirja ja määravad pöördumise uuesti. Kui tahad öelda miks, kirjuta märkus. Pöörduja selle kohta kirja ei saa.',
    send: 'Tühista määramine',

    /** For an operator unassigning a request someone else holds. */
    hintOther: (holder: string) =>
      `Pöördumine läheb tagasi triaažinimekirja ja kaob käsitleja ${holder} tahvlilt. Teised operaatorid saavad selle kohta kirja. Ei käsitleja ega pöörduja kirja ei saa.`,

    /** The section of the triage list. */
    sectionTitle: 'Määramine tühistatud',
    why: 'Kes ja millal',
    unassignedBy: (name: string) => `Määramise tühistas: ${name}`,
    unassignedFrom: (by: string, holder: string) => `Määramise tühistas: ${by} (käsitleja oli ${holder})`,
    deactivated: (name: string) => `Määramine tühistati, sest konto deaktiveeriti: ${name}`,
    at: (at: Moment) => `${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,

    refusedTitle: 'Määramist ei tühistatud',
    refusedDone: 'Tehtud pöördumise määramist ei saa tühistada.',
    refusedNotAssigned: 'Pöördumine pole kellelegi määratud.',
    back: 'Tagasi pöördumise juurde',
  },
  en: {
    title: 'Unassign',
    hint: 'The request goes back to the triage list and leaves your board. The operators get an email about it and assign the request again. If you want to say why, write a note. The requester gets no email about it.',
    send: 'Unassign',

    hintOther: (holder: string) =>
      `The request goes back to the triage list and leaves the board of ${holder}. The other operators get an email about it. Neither the handler nor the requester gets an email.`,

    sectionTitle: 'Unassigned',
    why: 'By whom and when',
    unassignedBy: (name: string) => `Unassigned by ${name}`,
    unassignedFrom: (by: string, holder: string) => `Unassigned by ${by} (the handler was ${holder})`,
    deactivated: (name: string) => `Unassigned because the account of ${name} was deactivated`,
    at: (at: Moment) => `${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,

    refusedTitle: 'The request was not unassigned',
    refusedDone: 'A Done request can’t be unassigned.',
    refusedNotAssigned: 'This request is not assigned to anyone.',
    back: 'Back to the request',
  },
});
