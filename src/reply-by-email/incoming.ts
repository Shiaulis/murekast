/**
 * A received email, as the app needs it, whoever delivered it. The
 * Lettermint adapter (`src/lettermint-inbound.ts`) makes it from a webhook;
 * nothing else here knows about Lettermint.
 */
export interface IncomingEmail {
  /** The delivering service's own id for this email, the same on every retry: an email is taken once. */
  id: string;
  /** Every address it was delivered to: the envelope recipient first, then To and Cc. */
  recipients: string[];
  /** The sender's address, from the From header, in lower case. */
  from: string;
  subject: string;
  /** The plain-text body, when the email had one. */
  text: string | null;
  /** The HTML body, when the email had one. Only read when there is no plain text. */
  html: string | null;
  /** Every header, in order, names as sent. */
  headers: { name: string; value: string }[];
  /** The envelope sender (Return-Path): empty or `<>` for a bounce, which has none; undefined when not known. */
  envelopeFrom?: string;
  /** The delivering service marked it as spam. */
  spam: boolean;
  /**
   * The sender's domain says this email is not from it (a DMARC fail):
   * someone may have put another person's address in From.
   */
  senderNotVerified: boolean;
  attachments: IncomingAttachment[];
}

export interface IncomingAttachment {
  filename: string;
  contentType: string;
  /** The bytes, when they came with the email. Missing when only a link to them came, and then the file is dropped. */
  content?: Uint8Array;
  /** Shown inside the email's text rather than attached, such as a logo in a signature. */
  inline: boolean;
}

/** The value of a header, the first time it appears, matched without regard to case. */
export function headerOf(email: Pick<IncomingEmail, 'headers'>, name: string): string | undefined {
  const lower = name.toLowerCase();
  return email.headers.find((header) => header.name.toLowerCase() === lower)?.value;
}
