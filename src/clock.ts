/** The only source of "now". Never call `new Date()` or `Date.now()` elsewhere. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};
