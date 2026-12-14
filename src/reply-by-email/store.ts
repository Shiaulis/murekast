import type { Db } from '../db/database.js';
import type { ImageContentType } from '../request-images/kind.js';
import '../requests/messages.js';
import './tables.js';

/** What a message that came by email has besides its text, for the staff request view. */
export interface FromEmail {
  /** The plain text as it arrived. */
  original: string;
  images: { id: string; contentType: ImageContentType }[];
}

/** The messages of a request that came by email, by message id. Without image bytes. */
export async function messagesFromEmail(db: Db, requestId: string): Promise<Map<string, FromEmail>> {
  const originals = await db
    .selectFrom('received_emails')
    .select(['message_id', 'original_text'])
    .where('request_id', '=', requestId)
    .where('outcome', '=', 'posted')
    .execute();
  const byMessage = new Map<string, FromEmail>();
  for (const row of originals) byMessage.set(row.message_id!, { original: row.original_text, images: [] });
  if (byMessage.size === 0) return byMessage;

  const images = await db
    .selectFrom('message_images')
    .select(['id', 'message_id', 'content_type'])
    .where('message_id', 'in', [...byMessage.keys()])
    .orderBy('id')
    .execute();
  for (const image of images) byMessage.get(image.message_id)?.images.push({ id: image.id, contentType: image.content_type });
  return byMessage;
}

/** One image of a message on this request, with its bytes, to serve it. */
export async function messageImage(
  db: Db,
  requestId: string,
  imageId: string,
): Promise<{ id: string; contentType: ImageContentType; data: Uint8Array } | undefined> {
  if (!/^[1-9][0-9]{0,17}$/.test(imageId)) return undefined;
  const row = await db
    .selectFrom('message_images')
    .innerJoin('request_messages', 'request_messages.id', 'message_images.message_id')
    .select(['message_images.id', 'message_images.content_type', 'message_images.data'])
    .where('message_images.id', '=', imageId)
    .where('request_messages.request_id', '=', requestId)
    .executeTakeFirst();
  return row && { id: row.id, contentType: row.content_type, data: row.data };
}

/** Where staff fetch an image of a message. */
export function messageImagePath(request: { id: string }, image: { id: string }): string {
  return `/requests/${request.id}/message-images/${image.id}`;
}
