import { RequestImage } from './image.js';
import type { RequestViewPart } from './part.js';

/** What the requester attached: the image. Each part in its own file and one line here. */
export const attachmentParts: RequestViewPart[] = [RequestImage];
