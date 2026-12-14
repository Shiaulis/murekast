import { requestViewPath } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';

/** Where the staff message form posts. */
export const messagesPath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/messages`;
