/**
 * The guards that hold back a request's "Confirm your request" email. A held request is kept as Unconfirmed like any other and waits in the
 * Unconfirmed section, marked with the guard, until an operator confirms it
 * by hand or deletes it. Nothing is dropped.
 *
 * - `hidden-field`, `many-from-address`, `sent-too-fast`: suspected spam
 *   (`suspected-spam.ts`).
 * - `pending-confirmation`: an earlier request from the same address still
 *   waits for the requester to confirm it (`confirmation-limits.ts`).
 * - `daily-cap`: the day's confirmation emails are used up
 *   (`confirmation-limits.ts`).
 */
export type HeldBy =
  | 'hidden-field'
  | 'many-from-address'
  | 'sent-too-fast'
  | 'pending-confirmation'
  | 'daily-cap';
