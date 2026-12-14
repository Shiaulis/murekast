import { defineText } from '../i18n.js';
import type { Moment } from './text.js';

const etMonths = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const enMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The text of `ConversationEntry`: the label of each kind and the time. */
export const conversationText = defineText({
  et: {
    kind: { note: 'Märkus (sisemine)', message: 'Sõnum' },
    at: (at: Moment) => `${at.day}. ${etMonths[at.month - 1]} ${at.year} kell ${at.time}`,
  },
  en: {
    kind: { note: 'Note (internal)', message: 'Message' },
    at: (at: Moment) => `${at.day} ${enMonths[at.month - 1]} ${at.year} at ${at.time}`,
  },
});
