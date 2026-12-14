import type { TestApp } from './app.js';

/** The request form's fields, with an optional image (see `test/support/images.ts`). */
export type RequestFormFields = Partial<typeof validRequestForm> & { image?: Blob };

/** A form a requester could send, with every field filled in correctly. */
export const validRequestForm = {
  name: 'Mari Maasikas',
  email: 'mari@example.com',
  topic: 'website',
  priority: 'major',
  description: 'Kodulehe üritustekalender ei avane.\nProovisin kahes brauseris.',
};

/**
 * Sends the request form from a new browser, as a requester would, and
 * returns the link in their "Confirm your request" email. The request is
 * Unconfirmed until something opens the link. While it is, a further request
 * from the same email gets no confirmation email, so a test that sends
 * several Unconfirmed requests gives each its own `email`.
 *
 *   const link = await sendRequest(app, { priority: 'urgent' });
 *   await app.browser().get(link);   // now it is New
 */
export async function sendRequest(
  app: TestApp,
  fields: RequestFormFields = {},
  path = '/request',
): Promise<string> {
  const form = { ...validRequestForm, ...fields };
  const before = app.outbox.to(form.email).length;
  await app.browser().post(path, form);
  const sent = app.outbox.to(form.email);
  // Only a new email counts: an earlier one's link would be another request's.
  const link = sent.length > before ? sent.at(-1)?.links[0] : undefined;
  if (!link) throw new Error(`No confirmation email was sent to ${form.email}`);
  return link;
}

/** Sends a request and confirms it by link, so it is New. */
export async function sendConfirmedRequest(
  app: TestApp,
  fields: RequestFormFields = {},
): Promise<void> {
  const link = await sendRequest(app, fields);
  await app.browser().get(link);
}
