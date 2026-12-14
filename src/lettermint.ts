import { z } from 'zod';
import type { Email, EmailSender } from './email.js';

/**
 * The real email sender: one `fetch` to Lettermint's HTTP API
 * (https://lettermint.co/docs/api-reference/sending/send). Railway blocks
 * SMTP on its lower plans, so there is no SMTP fallback.
 */

const defaultBaseUrl = 'https://api.lettermint.co/v1';

/** How long a send may take before it is given up, so a form post never hangs. */
const timeoutMs = 10_000;

const environmentSchema = z
  .object({
    LETTERMINT_API_TOKEN: z.string().min(1).optional(),
    EMAIL_FROM: z.string().min(1).optional(),
    LETTERMINT_BASE_URL: z
      .url()
      .default(defaultBaseUrl)
      .transform((url) => url.replace(/\/+$/, '')),
    /** Railway sets it in every deployment; it is never set locally. */
    RAILWAY_ENVIRONMENT_NAME: z.string().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.RAILWAY_ENVIRONMENT_NAME !== undefined && env.LETTERMINT_API_TOKEN === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['LETTERMINT_API_TOKEN'],
        message: 'needed on Railway: without it no email is sent and sign-in links are written to the log',
      });
    }
    if (env.LETTERMINT_API_TOKEN !== undefined && env.EMAIL_FROM === undefined) {
      ctx.addIssue({ code: 'custom', path: ['EMAIL_FROM'], message: 'needed with LETTERMINT_API_TOKEN' });
    }
    if (env.EMAIL_FROM !== undefined && env.LETTERMINT_API_TOKEN === undefined) {
      ctx.addIssue({ code: 'custom', path: ['LETTERMINT_API_TOKEN'], message: 'needed with EMAIL_FROM' });
    }
  });

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

interface Tools {
  fetch: Fetch;
  log: (line: string) => void;
}

/**
 * Lettermint when LETTERMINT_API_TOKEN and EMAIL_FROM are set; otherwise
 * emails are only written to the log, for local development. Only one of the
 * two set is a mistake, and the app refuses to start. On Railway the app also
 * refuses to start without them, so a missing variable fails the deploy
 * instead of leaving the site without email.
 */
export function emailSenderFromEnvironment(
  env: Record<string, string | undefined>,
  tools: Partial<Tools> = {},
): EmailSender {
  const { fetch = globalThis.fetch, log = console.log } = tools;
  const parsed = environmentSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Email settings are wrong:\n${z.prettifyError(parsed.error)}`);
  }
  const { LETTERMINT_API_TOKEN: token, EMAIL_FROM: from, LETTERMINT_BASE_URL: baseUrl } = parsed.data;
  if (token === undefined || from === undefined) {
    log('Emails are only logged: LETTERMINT_API_TOKEN is not set');
    return logOnlySender(log);
  }
  log(`Emails are sent through Lettermint at ${baseUrl}`);
  return lettermintSender({ token, from, baseUrl }, { fetch, log });
}

/**
 * For local development: the email's links (a sign-in link, "Confirm your
 * request") are logged so the developer can open them; the rest of the body
 * is not. A sign-in link is a secret, so this is never the production sender.
 */
function logOnlySender(log: Tools['log']): EmailSender {
  return {
    async send(email) {
      log(`Email not sent (no sender set up): to ${email.to}, subject "${email.subject}"`);
      for (const link of linksIn(email.html)) {
        log(`  link: ${link}`);
      }
    },
  };
}

/** The `href` of each link in the HTML, each once, in order. */
function linksIn(html: string): string[] {
  const links = [...html.matchAll(/<a\b[^>]*?\shref="([^"]*)"/gi)].map((match) => decodeAttribute(match[1]!));
  return [...new Set(links)];
}

function decodeAttribute(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/**
 * Never throws. A failed send is logged with what is needed to find the
 * email (recipient, subject, Lettermint's answer), never its body, and the
 * caller carries on: whatever the page saved stays saved.
 */
function lettermintSender(
  config: { token: string; from: string; baseUrl: string },
  { fetch, log }: Tools,
): EmailSender {
  return {
    async send(email: Email) {
      const about = `to ${email.to}, subject "${email.subject}"`;
      try {
        const response = await fetch(`${config.baseUrl}/send`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'x-lettermint-token': config.token,
          },
          body: JSON.stringify({
            from: config.from,
            to: [email.to],
            reply_to: [email.replyTo],
            subject: email.subject,
            html: email.html,
            text: email.plainText,
            ...(email.headers && { headers: lettermintHeaders(email.headers) }),
            // Story 88: no open or click tracking, whatever the route's default.
            settings: { track_opens: false, track_clicks: false },
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          log(`Email not sent: Lettermint answered ${response.status}${await errorCode(response)}, ${about}`);
          return;
        }
        const answer = (await response.json().catch(() => ({}))) as { message_id?: unknown };
        log(`Email sent: message ${String(answer.message_id)}, ${about}`);
      } catch (error) {
        const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        log(`Email not sent: ${reason}, ${about}`);
      }
    },
  };
}

/**
 * The headers to send. Lettermint replaces a Message-ID it is given unless
 * `X-LM-Preserve-Message-ID` is set, and the thread of a request's emails
 * depends on it (https://lettermint.co/docs/api-reference/sending/send).
 */
function lettermintHeaders(headers: Record<string, string>): Record<string, string> {
  return 'Message-ID' in headers ? { ...headers, 'X-LM-Preserve-Message-ID': 'true' } : headers;
}

/**
 * Lettermint's error code or short message, if it gave one. Not the whole
 * answer: a validation error can repeat what was sent.
 */
async function errorCode(response: Response): Promise<string> {
  try {
    const answer = (await response.json()) as { error?: { code?: unknown }; message?: unknown };
    const code = answer.error?.code ?? answer.message;
    return typeof code === 'string' ? ` (${code.slice(0, 100)})` : '';
  } catch {
    return '';
  }
}
