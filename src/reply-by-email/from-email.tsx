import type { Language } from '../i18n.js';
import type { RequestRow } from '../requests/tables.js';
import { messageImagePath, type FromEmail } from './store.js';
import { text } from './text.js';

/**
 * Below a message that came by email, in the staff request view: that it
 * came by email, its images, and the original email folded away, for when
 * the clean-up removed too much or too little. The requester's page shows
 * none of this.
 */
export function FromEmailExtras(props: { request: Pick<RequestRow, 'id'>; fromEmail: FromEmail; lang: Language }) {
  const t = text[props.lang];
  const { images, original } = props.fromEmail;
  return (
    <div class="from-email">
      <p class="hint">{t.byEmail}</p>
      {images.length > 0 && (
        <p class="message-images">
          {images.map((image, index) => (
            <>
              {index > 0 && ' · '}
              <a href={messageImagePath(props.request, image)} {...(image.contentType === 'image/heic' && { download: true })}>
                {t.image(index + 1)}
                {image.contentType === 'image/heic' ? ' (HEIC)' : ''}
              </a>
            </>
          ))}
        </p>
      )}
      <details class="original-email">
        <summary>{t.original}</summary>
        <p class="hint">{t.originalHint}</p>
        <pre>{original}</pre>
      </details>
    </div>
  );
}
