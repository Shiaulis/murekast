/**
 * How many days a request has waited: the number of whole 24-hour periods
 * since it was confirmed (became New), by the app's clock. It is 0 for the
 * first 24 hours, 1 from exactly 24 hours, and so on. Calendar days and time
 * zones play no part, so a request confirmed late in the evening still shows
 * 0 the next morning. Never negative.
 *
 * The one rule for days waited: the triage list uses it, and the board
 * reuses it.
 */
export function daysWaited(confirmedAt: Date, now: Date): number {
  const day = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((now.getTime() - confirmedAt.getTime()) / day));
}
