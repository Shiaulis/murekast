import type { Account } from '../accounts/accounts.js';
import type { Language } from '../i18n.js';
import { text } from './text.js';

/**
 * The menu in the header of every staff page: the way from any staff page
 * to the others, and out. A handler doesn't get the operator pages.
 *
 * The addresses are written out here, not imported from the areas: each
 * area's routes import the layout, and the menu is the one place that
 * names them all.
 */
export function StaffMenu(props: { account: Account; lang: Language }) {
  const t = text[props.lang];
  const operator = props.account.role === 'operator';
  return (
    <nav class="staff-menu" aria-label={t.staffMenu}>
      <a href="/staff">{t.staffHome}</a>
      <a href="/board">{t.board}</a>
      {operator && <a href="/triage">{t.triage}</a>}
      {operator && <a href="/staff/accounts">{t.accounts}</a>}
      <a href="/staff/profile">{t.profile}</a>
      <form method="post" action="/sign-out">
        <button type="submit">{t.signOut}</button>
      </form>
    </nav>
  );
}

/** A staff page has the signed-in account on `c.var` (see `requireStaff`). */
export function staffAccount(c: { var: object }): Account | undefined {
  return (c.var as { account?: Account }).account;
}
