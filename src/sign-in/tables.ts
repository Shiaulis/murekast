import type { Generated } from 'kysely';

/** One-time sign-in links: the email-link method's own table. */
export interface SignInLinksTable {
  id: Generated<number>;
  account_id: number;
  /** SHA-256 of the token in the link. The token itself is never stored. */
  token_hash: string;
  created_at: Date;
  expires_at: Date;
  used_at: Date | null;
}

declare module '../db/database.js' {
  interface Database {
    sign_in_links: SignInLinksTable;
  }
}
