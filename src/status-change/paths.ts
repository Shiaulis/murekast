import { requestViewPath } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';

/** Where the status picker posts. */
export const statusPath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/status`;
