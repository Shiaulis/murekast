import type { Language } from '../i18n.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/**
 * Why an Unconfirmed request got no confirmation email: the guard that held
 * it (`src/request-form/held.ts`), or plain "Suspected spam" for one marked
 * before the guards were recorded. Nothing for a request whose email was
 * sent. With `hint`, also what the guard means, for the request view.
 */
export function HeldMark(props: { request: RequestRow; lang: Language; hint?: boolean }) {
  const { request, lang, hint } = props;
  const t = text[lang];
  if (request.held_by !== null) {
    return (
      <>
        <strong class="spam-mark">{t.held[request.held_by]}</strong>
        {hint && <> {t.heldHint[request.held_by]}</>}
      </>
    );
  }
  if (!request.suspected_spam) return null;
  return (
    <>
      <strong class="spam-mark">{t.suspectedSpam}</strong>
      {hint && <> {t.suspectedSpamHint}</>}
    </>
  );
}
