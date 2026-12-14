import type { Language } from '../i18n.js';
import { defineText } from '../i18n.js';

/**
 * The name of the hidden field. Chosen so that no browser or password
 * manager fills it in on its own (no name, email, address, phone, company,
 * url or website), which would mark a real requester's request as spam.
 */
export const trapField = 'reference';

const text = defineText({
  et: { label: 'Jäta see väli tühjaks' },
  en: { label: 'Leave this field empty' },
});

/**
 * A field that people never see and bots fill in. It is hidden from sight
 * by `public/styles/request-form-trap.css` (not by an attribute, which
 * simple bots skip), from screen readers by `aria-hidden`, from the
 * keyboard by `tabindex="-1"`, and from autofill by `autocomplete="off"`;
 * browsers also don't fill a field that isn't shown. Should the stylesheet
 * not load, its label says to leave it empty.
 */
export function SpamTrap(props: { lang: Language }) {
  return (
    <div class="request-form-trap" aria-hidden="true">
      <label for={trapField}>{text[props.lang].label}</label>
      <input type="text" id={trapField} name={trapField} value="" tabindex={-1} autocomplete="off" />
    </div>
  );
}
