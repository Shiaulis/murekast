import type { Context, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv } from '../app.js';
import { imageKindOf } from '../request-images/kind.js';
import type { CheckedImage } from '../request-images/store.js';
import { emptyForm, formFields, type FormValues } from './validation.js';

/** The largest image the form takes: 10 MB. */
export const maxImageBytes = 10 * 1024 * 1024;

/**
 * The largest form that is read at all: the image and room for the typed
 * fields. A form between this and `maxImageBytes` is read and refused with
 * the image's error like any other mistake.
 */
const maxFormBytes = maxImageBytes + 1024 * 1024;

/** How much of a too-large form is read to find what was typed before the image. */
const typedPartBytes = 256 * 1024;

/**
 * The largest too-large form whose rest is read and dropped before the
 * answer, and how long that may take. Covers a phone photo or a short video
 * chosen by mistake, sent over a slow line.
 */
const maxDrainedFormBytes = 100 * 1024 * 1024;
const drainTimeLimitMs = 120 * 1000;

/** Why an image was refused. */
export type ImageError = 'tooLarge' | 'wrongType';

export type PostedImage =
  /** No image was chosen. */
  | { sent: false }
  | { sent: true; image: CheckedImage }
  | { sent: true; error: ImageError };

/**
 * The image field of a posted form. A browser sends an empty file with no
 * name when none was chosen; that is no image.
 */
export async function checkPostedImage(value: unknown): Promise<PostedImage> {
  if (!(value instanceof File) || (value.size === 0 && value.name === '')) return { sent: false };
  if (value.size > maxImageBytes) return { sent: true, error: 'tooLarge' };
  const kind = await imageKindOf(value);
  if (!kind) return { sent: true, error: 'wrongType' };
  return { sent: true, image: { kind, bytes: new Uint8Array(await value.arrayBuffer()) } };
}

/**
 * Refuses a form larger than `maxFormBytes` without reading it into memory.
 * Browsers send a form's length first, so it is refused by that. What was
 * typed is then found in the start of the form, since the image is its
 * last field, and handed to `tooLarge` to show the form again.
 *
 * The answer waits until the browser has sent the whole form, reading and
 * dropping the rest. Safari, and other browsers, show their own "connection
 * lost" page if the answer comes while they are still sending and the
 * connection is closed under them. `@hono/node-server` only reads on for half a
 * second after answering. A form over `maxDrainedFormBytes`, or one still
 * not sent after `drainTimeLimitMs`, is answered at once and its connection
 * closed, so the wait cannot be used to hold the server.
 *
 * A form sent without a length is cut off once it grows too large, and then
 * what was typed is lost.
 */
export function limitFormSize(
  tooLarge: (c: Context<AppEnv>, typed: FormValues) => Response | Promise<Response>,
): MiddlewareHandler<AppEnv> {
  return bodyLimit({
    maxSize: maxFormBytes,
    onError: async (c) => {
      const typed = await typedBeforeImage(c.req.raw);
      await dropRestOfForm(c.req.raw);
      return tooLarge(c as Context<AppEnv>, typed);
    },
  });
}

/** The text fields of a form, as typed. Anything else is left empty. */
export function typedValues(body: Record<string, unknown>): FormValues {
  const values = { ...emptyForm };
  for (const field of formFields) {
    const value = body[field];
    if (typeof value === 'string') values[field] = value;
  }
  return values;
}

/**
 * Reads only the start of a too-large multipart form and keeps the fields
 * that end within it. The cut is made at the last part boundary found, and
 * the form is closed there, so the half-sent image is dropped.
 */
async function typedBeforeImage(request: Request): Promise<FormValues> {
  const boundary = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(request.headers.get('Content-Type') ?? '');
  const body = request.body;
  if (!boundary || !body || body.locked) return typedValues({});
  const delimiter = `--${boundary[1] ?? boundary[2]}`;

  const reader = body.getReader();
  const start = new Uint8Array(typedPartBytes);
  let length = 0;
  try {
    while (length < typedPartBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.length, typedPartBytes - length);
      start.set(value.subarray(0, take), length);
      length += take;
    }
  } finally {
    // Not cancelled, which would close the connection: the rest is read next.
    reader.releaseLock();
  }

  const text = Buffer.from(start.subarray(0, length)).toString('latin1');
  const cut = text.lastIndexOf(`\r\n${delimiter}`);
  if (cut < 0) return typedValues({});
  const closed = Buffer.concat([Buffer.from(text.slice(0, cut), 'latin1'), Buffer.from(`\r\n${delimiter}--\r\n`)]);
  try {
    const form = await new Response(closed, { headers: { 'Content-Type': request.headers.get('Content-Type')! } }).formData();
    return typedValues(Object.fromEntries([...form].filter(([, value]) => typeof value === 'string')));
  } catch {
    return typedValues({});
  }
}

/**
 * Reads the rest of a too-large form and drops it, keeping nothing, so the
 * answer is sent once the browser has finished sending. Stops at once for a
 * form longer than `maxDrainedFormBytes` and after `drainTimeLimitMs`.
 */
async function dropRestOfForm(request: Request): Promise<void> {
  const body = request.body;
  const length = Number(request.headers.get('Content-Length'));
  if (!body || body.locked || !(length <= maxDrainedFormBytes)) return;

  const reader = body.getReader();
  let timer: NodeJS.Timeout | undefined;
  const outOfTime = new Promise<'outOfTime'>((resolve) => {
    timer = setTimeout(() => resolve('outOfTime'), drainTimeLimitMs);
    timer.unref();
  });
  let read = 0;
  try {
    while (read <= maxDrainedFormBytes) {
      const next = reader.read();
      // A read still waiting when time runs out fails once the lock is released.
      next.catch(() => {});
      const chunk = await Promise.race([next, outOfTime]);
      if (chunk === 'outOfTime' || chunk.done) break;
      read += chunk.value.length;
    }
  } catch {
    // The browser gave up; the answer goes nowhere, but is made as usual.
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}
