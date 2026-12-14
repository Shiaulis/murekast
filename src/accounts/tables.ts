import type { Generated } from 'kysely';
import type { Language } from '../i18n.js';

export type Role = 'operator' | 'handler';

export interface AccountsTable {
  id: Generated<number>;
  /** Trimmed and in lower case. */
  email: string;
  display_name: string;
  role: Role;
  language: Language;
  active: Generated<boolean>;
  created_at: Date;
}

export interface SessionsTable {
  id: Generated<number>;
  account_id: number;
  /** SHA-256 of the token in the session cookie. The token itself is never stored. */
  token_hash: string;
  created_at: Date;
  expires_at: Date;
}

declare module '../db/database.js' {
  interface Database {
    accounts: AccountsTable;
    sessions: SessionsTable;
  }
}
