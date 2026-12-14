import type { Selectable } from 'kysely';
import type { ImageContentType } from './kind.js';

/** One row per request that has an image. Read the bytes (`data`) only to serve the image. */
export interface RequestImagesTable {
  request_id: string;
  /** The type found in the file's first bytes, never the one the browser declared. */
  content_type: ImageContentType;
  size: number;
  data: Uint8Array;
}

export type RequestImageRow = Selectable<RequestImagesTable>;

declare module '../db/database.js' {
  interface Database {
    request_images: RequestImagesTable;
  }
}
