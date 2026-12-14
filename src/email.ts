import { randomBytes } from 'node:crypto';
import type { Child } from 'hono/jsx';
import { plainTextOf } from './email-text.js';
import type { Language } from './i18n.js';
import type { Settings } from './settings.js';

/**
 * What a page or module asks to send. There is no free Reply-To here on
 * purpose: only `replyTo`, which only `replyToFor()` in
 * `src/reply-by-email/reply-address.ts` makes.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  /** The language the email is written in. */
  language: Language;
  /** The body as JSX, the same way pages are written. */
  body: Child;
  /**
   * The request's reply address for this reader, when replying by email
   * is on and this email may be answered by email. Without it the
   * Reply-To is the operator address.
   */
  replyTo?: ReplyTo;
}

declare const replyToMark: unique symbol;

/**
 * A reply address of one request and one reader, and the thread its emails
 * belong to. Made only by `replyToFor()`, so no other address can become a
 * Reply-To.
 */
export interface ReplyTo {
  readonly address: string;
  /** The Message-ID every email to this reader about this request refers to, so mail apps keep them together. */
  readonly thread: string;
  readonly [replyToMark]: true;
}

/** What actually goes out. */
export interface Email {
  to: string;
  subject: string;
  replyTo: string;
  language: Language;
  html: string;
  /** The same body as plain text, sent beside the HTML. */
  plainText: string;
  /** `Message-ID`, `In-Reply-To` and `References`, only for an email that may be answered by email. */
  headers?: Record<string, string>;
}

/** Delivers an email. The real one calls Lettermint; tests record an outbox. */
export interface EmailSender {
  send(email: Email): Promise<void>;
}

/** The one way the app sends email: `deps.mailer.send(...)`. */
export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Every email passes through here, so every email gets the operator address
 * as Reply-To: a requester who presses Reply reaches the operator, never a
 * handler's own mailbox. The one exception is an email given a `replyTo`
 * while replying by email is on: its reply then comes back to the app
 *, and it carries the headers that keep one conversation per request
 * in the reader's mail app.
 */
export function createMailer(settings: Settings, sender: EmailSender): Mailer {
  return {
    async send(message) {
      const body = String(await message.body);
      const reply = settings.replyByEmail && message.replyTo;
      await sender.send({
        to: message.to,
        subject: message.subject,
        replyTo: reply ? reply.address : settings.operatorEmail,
        language: message.language,
        html: `<!doctype html><html lang="${message.language}"><body>${body}</body></html>`,
        plainText: plainTextOf(body),
        ...(reply && settings.replyByEmail && { headers: threadHeaders(reply, settings.replyByEmail.domain) }),
      });
    },
  };
}

function threadHeaders(reply: ReplyTo, domain: string): Record<string, string> {
  return {
    'Message-ID': `<${randomBytes(16).toString('hex')}@${domain}>`,
    'In-Reply-To': reply.thread,
    References: reply.thread,
  };
}
