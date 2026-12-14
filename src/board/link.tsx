import type { Language } from '../i18n.js';
import { boardPath } from './routes.js';
import { text } from './text.js';

/** The link to the board on the staff page, for operators and handlers alike. */
export function BoardLink(props: { lang: Language }) {
  return (
    <p>
      <a href={boardPath}>{text[props.lang].link}</a>
    </p>
  );
}
