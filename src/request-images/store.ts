import type { Db } from '../db/database.js';
import type { RequestRow } from '../requests/tables.js';
import { imageContentTypes, type ImageContentType, type ImageKind } from './kind.js';
import './tables.js';

/** An image from the form, already checked. */
export interface CheckedImage {
  kind: ImageKind;
  bytes: Uint8Array;
}

/** Saves a request's image. Give it the transaction that creates the request, so neither is saved alone. */
export async function saveRequestImage(db: Db, requestId: string, image: CheckedImage): Promise<void> {
  await db
    .insertInto('request_images')
    .values({
      request_id: requestId,
      content_type: imageContentTypes[image.kind],
      size: image.bytes.byteLength,
      data: image.bytes,
    })
    .execute();
}

/** The type of a request's image, without its bytes, or undefined when it has none. */
export async function requestImageType(db: Db, requestId: string): Promise<ImageContentType | undefined> {
  const row = await db
    .selectFrom('request_images')
    .select('content_type')
    .where('request_id', '=', requestId)
    .executeTakeFirst();
  return row?.content_type;
}

/** A request's image with its bytes, to serve it. */
export async function requestImage(
  db: Db,
  requestId: string,
): Promise<{ contentType: ImageContentType; data: Uint8Array } | undefined> {
  const row = await db
    .selectFrom('request_images')
    .select(['content_type', 'data'])
    .where('request_id', '=', requestId)
    .executeTakeFirst();
  return row && { contentType: row.content_type, data: row.data };
}

/** Where staff fetch a request's image. Only staff who may open the request get it. */
export function requestImagePath(request: Pick<RequestRow, 'id'>): string {
  return `/requests/${request.id}/image`;
}
