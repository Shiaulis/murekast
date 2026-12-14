import { RequestMessages } from '../messages/messages-part.js';
import { RequestNotes } from '../notes/notes-part.js';
import type { RequestViewPart } from './part.js';

/**
 * What has been written on the request: the notes and the messages
 *. Each in its own file and one line here. Each entry is drawn with
 * `ConversationEntry` (`conversation-entry.tsx`), whose kind tells notes
 * and messages apart.
 */
export const conversationParts: RequestViewPart[] = [RequestMessages, RequestNotes];
