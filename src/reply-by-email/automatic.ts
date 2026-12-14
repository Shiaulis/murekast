import { headerOf, type IncomingEmail } from './incoming.js';

/**
 * Why an email was sent by a machine rather than a person, or undefined:
 * an auto-reply ("out of office"), a bounce or delivery report, or a
 * mailing list. Such an email is
 * only logged, never posted and never kept, and nobody is emailed about
 * it, so two auto-responders can't keep answering each other through the
 * app (RFC 3834 and the headers mail systems use in practice).
 */
export function machineSent(email: IncomingEmail): string | undefined {
  if (email.envelopeFrom !== undefined && /^\s*<?\s*>?\s*$/.test(email.envelopeFrom)) return 'bounce (no envelope sender)';
  if (/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)@/i.test(email.from)) return 'bounce or no-reply sender';

  const autoSubmitted = headerOf(email, 'Auto-Submitted');
  if (autoSubmitted !== undefined && autoSubmitted.trim().toLowerCase() !== 'no') return `Auto-Submitted: ${autoSubmitted.trim().slice(0, 40)}`;
  const precedence = headerOf(email, 'Precedence')?.trim().toLowerCase();
  if (precedence && ['bulk', 'junk', 'list', 'auto_reply', 'auto-reply'].includes(precedence)) return `Precedence: ${precedence}`;
  for (const name of ['X-Autoreply', 'X-Autorespond', 'X-Autoresponder', 'X-Auto-Reply', 'List-Id', 'List-Unsubscribe']) {
    if (headerOf(email, name) !== undefined) return name;
  }
  if (/^multipart\/report\b/i.test(headerOf(email, 'Content-Type') ?? '')) return 'delivery report';
  // Some out-of-office replies set none of the above, but say so in the subject.
  if (/^(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|automaatne vastus|automaatvastus|kontorist väljas|eemal)\b/i.test(email.subject.trim())) {
    return 'out-of-office subject';
  }
  return undefined;
}
