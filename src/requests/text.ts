import { defineText } from '../i18n.js';
import type { RequestStatus } from './lifecycle.js';

/** Each status's name, as requesters and staff see it. */
export const statusText = defineText<Record<RequestStatus, string>>({
  et: {
    unconfirmed: 'Kinnitamata',
    new: 'Uus',
    todo: 'Teha',
    in_progress: 'Töös',
    waiting: 'Ootel',
    done: 'Tehtud',
  },
  en: {
    unconfirmed: 'Unconfirmed',
    new: 'New',
    todo: 'To do',
    in_progress: 'In progress',
    waiting: 'Waiting',
    done: 'Done',
  },
});

/** Each priority's name and one-line hint, as the requester sees them. */
export const priorityText = defineText({
  et: {
    urgent: { name: 'Kiire', hint: 'Ma ei saa üldse töötada.' },
    major: { name: 'Oluline', hint: 'Saan töötada, aga see segab tõsiselt.' },
    minor: { name: 'Tavaline', hint: 'Häirib, aga saan hakkama.' },
  },
  en: {
    urgent: { name: 'Urgent', hint: 'I can’t work at all.' },
    major: { name: 'Major', hint: 'I can work, but it gets badly in the way.' },
    minor: { name: 'Normal', hint: 'Annoying, but I can manage.' },
  },
});
