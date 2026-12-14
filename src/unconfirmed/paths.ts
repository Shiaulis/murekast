import { requestViewPath } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';

/** Where the confirm-by-hand form posts. */
export const confirmPath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/confirm`;

/** The page that asks before deleting, and where its form posts. */
export const deletePath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/delete`;
