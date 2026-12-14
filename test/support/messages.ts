import type { Browser, TestApp } from './app.js';

/**
 * Writing and reading messages in tests, the way people do: through the
 * form on the page. Nothing here reads the database.
 *
 *   await writeMessage(handler, path, 'Mis brauserit kasutad?');        // staff, in the request view
 *   const link = requestPageLink(app);                                  // from the requester's first email
 *   await writeOnRequestPage(app.browser(), link, 'Firefoxi.');         // the requester
 */

/** The link to the request page, from the first email to the requester. */
export function requestPageLink(app: TestApp, requesterEmail = 'mari@example.com'): string {
  const link = app.outbox.to(requesterEmail)[0]?.links[0];
  if (!link) throw new Error(`No email was sent to ${requesterEmail}`);
  return link;
}

/** Opens the page, fills in its message form and sends it, hidden fields included. */
async function sendMessageForm(browser: Browser, pageAddress: string, message: string): Promise<Response> {
  const html = await (await browser.get(pageAddress)).text();
  const form = html.match(/<form method="post" action="([^"]*\/messages)"[\s\S]*?<\/form>/);
  if (!form) throw new Error(`${pageAddress} has no message form`);
  const hidden: Record<string, string> = {};
  for (const field of form[0].matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)"/g)) hidden[field[1]!] = field[2]!;
  return browser.post(form[1]!, { ...hidden, message });
}

/** A handler or an operator writes a message in the staff request view. */
export function writeMessage(staff: Browser, requestPath: string, message: string): Promise<Response> {
  return sendMessageForm(staff, requestPath, message);
}

/** The requester writes a message on their request page. */
export function writeOnRequestPage(requester: Browser, link: string, message: string): Promise<Response> {
  return sendMessageForm(requester, link, message);
}

/** The messages in the staff request view, each as one line: label, who, time, text. */
export async function messagesIn(staff: Browser, requestPath: string): Promise<string[]> {
  const html = await (await staff.get(requestPath)).text();
  return [...html.matchAll(/<li class="conversation-entry message">([\s\S]*?)<\/li>/g)].map((entry) => plain(entry[1]!));
}

/** The messages on the request page, each as one line: who, time, text. */
export async function messagesOnRequestPage(requester: Browser, link: string): Promise<string[]> {
  const html = await (await requester.get(link)).text();
  return [...html.matchAll(/<li class="request-message[^"]*">([\s\S]*?)<\/li>/g)].map((entry) => plain(entry[1]!));
}

function plain(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}
