import type { Browser, TestApp } from './app.js';
import { sendConfirmedRequest, validRequestForm } from './requests.js';

/**
 * Assigning requests in tests, the way an operator does: through the form
 * in the staff request view. Nothing here reads the database.
 *
 *   const operator = await signedInOperator(app);
 *   const handler = await signedInHandler(app, { displayName: 'Hele Handler' });
 *   const path = await sendAssignedRequest(app, operator, 'Hele Handler', { priority: 'urgent' });
 *   await handler.get(path);          // the request, now To do
 */

/** The address of the newest New request in the staff request view, from the operator email about it. */
export function newestRequestPath(app: TestApp, operatorEmail = 'operator.olev@example.com'): string {
  const link = app.outbox
    .to(operatorEmail)
    .filter((email) => /^(Uus pöördumine|New request) \[/.test(email.subject))
    .at(-1)?.links[0];
  if (!link) throw new Error(`No new-request email was sent to ${operatorEmail}`);
  return new URL(link).pathname;
}

/** The value of the account with this display name in the assign form of a request view, if it is offered. */
export async function handlerChoice(operator: Browser, requestPath: string, displayName: string): Promise<string | undefined> {
  const html = await (await operator.get(requestPath)).text();
  const select = html.match(/<select[^>]*name="handler"[\s\S]*?<\/select>/)?.[0] ?? '';
  for (const option of select.matchAll(/<option value="(\d+)"[^>]*>([^<]*)<\/option>/g)) {
    if (option[2] === displayName || option[2]!.startsWith(`${displayName} (`)) return option[1]!;
  }
  return undefined;
}

/** Assigns the request at this address to the account with this display name, as the operator. */
export async function assignRequest(operator: Browser, requestPath: string, displayName: string): Promise<Response> {
  const choice = await handlerChoice(operator, requestPath, displayName);
  if (!choice) throw new Error(`${displayName} is not offered as a handler on ${requestPath}`);
  return operator.post(`${requestPath}/assign`, { handler: choice });
}

/**
 * Sends a request, confirms it and assigns it, so it is To do. Returns its
 * address in the staff request view. `operatorEmail` is the address of the
 * operator whose browser this is.
 */
export async function sendAssignedRequest(
  app: TestApp,
  operator: Browser,
  displayName: string,
  fields: Partial<typeof validRequestForm> = {},
  operatorEmail = 'operator.olev@example.com',
): Promise<string> {
  await sendConfirmedRequest(app, fields);
  const path = newestRequestPath(app, operatorEmail);
  const page = await assignRequest(operator, path, displayName);
  if (page.status !== 200) throw new Error(`Assigning ${path} to ${displayName} failed: ${page.status}`);
  return path;
}
