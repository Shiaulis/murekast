import { requestViewPath } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';

/** Where the Unassign button posts. */
export const unassignPath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/unassign`;
