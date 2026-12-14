import { newRequestsSection } from './new-requests.js';
import { unassignedSection } from './unassigned.js';
import type { TriageSection } from './section.js';
import { unpostedEmailsSection } from '../reply-by-email/unposted-section.js';
import { unconfirmedSection } from '../unconfirmed/section.js';

/**
 * The sections of the triage list, top to bottom. Each is its own component
 * in its own file; a ticket adds a section with one line here:
 * Unconfirmed, the requests that were unassigned (by their handler, by an
 * operator, or when an account was deactivated), and the emails to a reply
 * address that were not posted.
 */
export const triageSections: TriageSection[] = [
  unassignedSection,
  newRequestsSection,
  unconfirmedSection,
  unpostedEmailsSection,
];
