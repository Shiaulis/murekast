import type { RequestRow } from '../requests/tables.js';

/**
 * The staff request view of one request: `/requests/<id>`. It is for
 * operators and handlers, and is not the requester's request page.
 */
export function requestViewPath(request: Pick<RequestRow, 'id'>): string {
  return `/requests/${request.id}`;
}

/**
 * The query the request view takes, after a status change, to say the
 * request went back to the triage list because its handler is no longer
 * active.
 */
export const returnedToTriageNotice = 'returned-to-triage';

/** The same, as a full link for emails. */
export function requestViewUrl(baseUrl: string, request: Pick<RequestRow, 'id'>): string {
  return `${baseUrl}${requestViewPath(request)}`;
}
