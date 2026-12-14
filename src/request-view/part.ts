import type { Child } from 'hono/jsx';
import type { Account } from '../accounts/accounts.js';
import type { AppDeps } from '../app.js';
import type { Language } from '../i18n.js';
import type { RequestRow } from '../requests/tables.js';

/**
 * What every part of the request view gets: everything it needs to load
 * its own data (`deps`), the request, who is looking and in which language.
 */
export interface RequestViewProps {
  deps: AppDeps;
  request: RequestRow;
  account: Account;
  lang: Language;
}

/**
 * One part of the request view, in its own file, for example the topic and
 * priority picker or the notes. It may be async, to load what it shows, and
 * may return nothing when it has nothing to show for this request.
 */
export type RequestViewPart = (props: RequestViewProps) => Child | Promise<Child>;
