import type { Account } from '../accounts/accounts.js';
import type { Language } from '../i18n.js';
import { triagePath } from './routes.js';
import { text } from './text.js';

/** The link to the triage list on the staff page, for operators only. */
export function TriageLink(props: { account: Account; lang: Language }) {
  if (props.account.role !== 'operator') return null;
  return (
    <p>
      <a href={triagePath}>{text[props.lang].link}</a>
    </p>
  );
}
