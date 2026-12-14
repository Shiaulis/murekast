import { requestViewPath } from '../request-view/path.js';
import type { RequestRow } from '../requests/tables.js';

/** Where the assign form posts. */
export const assignPath = (request: Pick<RequestRow, 'id'>) => `${requestViewPath(request)}/assign`;

/** Where the topic and priority form posts. */
export const topicAndPriorityPath = (request: Pick<RequestRow, 'id'>) =>
  `${requestViewPath(request)}/topic-and-priority`;
