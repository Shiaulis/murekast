import { requestViewPath } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';

/** Where the note form posts. */
export const notesPath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/notes`;
