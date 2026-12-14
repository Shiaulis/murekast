import type { Generated, Selectable } from 'kysely';
import type { Language } from '../i18n.js';
import type { HeldBy } from '../request-form/held.js';
import type { Priority } from './priority.js';
import type { ConfirmedHow, RequestStatus } from './lifecycle.js';

/** One row per request. Later tickets add their columns here and in their own migration. */
export interface RequestsTable {
  id: Generated<string>;
  requester_name: string;
  requester_email: string;
  /** A topic `key` from the settings. */
  topic: string;
  priority: Priority;
  description: string;
  status: RequestStatus;
  /** The language the request was sent in: its emails and request page use it. */
  language: Language;
  /** The secret in the request page link. Stored readable, since every email to the requester carries it. */
  page_secret: string;
  sent_at: Date;
  /** When the request became New. Days waited count from here. Empty while Unconfirmed. */
  confirmed_at: Date | null;
  /** How it was confirmed. Empty while Unconfirmed. */
  confirmed_how: ConfirmedHow | null;
  /** The operator who confirmed it by hand. Empty otherwise. */
  confirmed_by: number | null;
  /** The form's checks marked it as likely sent by a bot. It got no confirmation email. */
  suspected_spam: Generated<boolean>;
  /** The guard that held back its confirmation email. Empty when it was sent, and on suspected spam from before the stronger guards. */
  held_by: HeldBy | null;
  /** When its "Confirm your request" email was sent. Empty when none was. */
  confirmation_sent_at: Date | null;
  /** The account the request is assigned to. Empty while Unconfirmed or New. */
  handler_id: number | null;
  /** When it was last assigned. Empty while Unconfirmed or New. */
  assigned_at: Date | null;
}

export type RequestRow = Selectable<RequestsTable>;

declare module '../db/database.js' {
  interface Database {
    requests: RequestsTable;
  }
}
