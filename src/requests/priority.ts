/** How much a request matters. Only sorts and labels; it never changes routing. */
export const priorities = ['urgent', 'major', 'minor'] as const;
export type Priority = (typeof priorities)[number];
