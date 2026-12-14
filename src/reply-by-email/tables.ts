import type { Generated } from 'kysely';
import type { ImageContentType } from '../request-images/kind.js';

/** The reply address of one request and one reader. See the migration `20261213T1240_reply_by_email.ts`. */
export interface ReplyAddressesTable {
  /** 32 lower-case hex characters: mail systems may change the case of an address, so it has none. */
  token: string;
  request_id: string;
  /** The staff account it was made for. Empty for the requester. */
  account_id: number | null;
  created_at: Date;
}

/**
 * Why a received email was not posted, or `posted`:
 * - `unknown address`: no reply address of a request, or its request is gone.
 * - `unknown sender`: not sent from the address the reply address was made for.
 * - `not verified`: the sender's domain says the email is not from it (DMARC).
 * - `spam`: from the right sender, but the delivering service marked it as spam.
 * - `not allowed`: from the right staff account, which no longer answers this request.
 * - `too many`: more emails for this request than `repliesPerHour` within the hour.
 * - `empty`: nothing was left once the quoted text and the signature were removed.
 * - `too long`: longer than a message may be once cleaned up.
 */
export const unpostedReasons = ['unknown address', 'unknown sender', 'not verified', 'spam', 'not allowed', 'too many', 'empty', 'too long'] as const;
export type UnpostedReason = (typeof unpostedReasons)[number];
export type EmailOutcome = 'posted' | UnpostedReason;

export interface ReceivedEmailsTable {
  id: Generated<string>;
  inbound_id: string;
  request_id: string | null;
  /** The message it became. Empty unless posted. */
  message_id: string | null;
  from_address: string;
  subject: string;
  /** The plain text as received, before the clean-up. Staff only. */
  original_text: string;
  outcome: EmailOutcome;
  received_at: Date;
}

export interface MessageImagesTable {
  id: Generated<string>;
  message_id: string;
  content_type: ImageContentType;
  size: number;
  data: Uint8Array;
}

declare module '../db/database.js' {
  interface Database {
    reply_addresses: ReplyAddressesTable;
    received_emails: ReceivedEmailsTable;
    message_images: MessageImagesTable;
  }
}
