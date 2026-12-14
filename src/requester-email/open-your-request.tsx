import { emailButtonStyle } from '../email-button.js';
import type { Language } from '../i18n.js';
import { requestPageUrl } from '../requests/lifecycle.js';
import type { RequestRow } from '../requests/tables.js';
import { text } from './text.js';

/**
 * The part every email to a requester ends with, after the "Confirm your
 * request" email: an "Open your request" button to their request page, and
 * a line asking them to use it rather than Reply (or, when replying by
 * email is on and the email carries a reply address, to reply or use it). In the request's own
 * language, which is the email's language. The Done email and the
 * message emails use it.
 *
 *   body: (<div><p>...</p><OpenYourRequest baseUrl={settings.baseUrl} request={request} /></div>)
 */
export function OpenYourRequest(props: {
  baseUrl: string;
  request: Pick<RequestRow, 'page_secret' | 'language'>;
  /**
   * The email's reply comes back to the request: then the line says
   * to reply or use the button. Only when the email has a `replyTo`.
   */
  replyByEmail?: boolean;
}) {
  const t = text[props.request.language];
  return (
    <>
      <p>
        <a href={requestPageUrl(props.baseUrl, props.request)} style={emailButtonStyle}>
          {t.button}
        </a>
      </p>
      <p>{props.replyByEmail ? t.replyOrButton : t.useTheButton}</p>
    </>
  );
}

/** The greeting at the top of an email to a requester. */
export function greeting(lang: Language, name: string): string {
  return text[lang].greeting(name);
}
