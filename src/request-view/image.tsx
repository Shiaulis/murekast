import { defineText } from '../i18n.js';
import { requestImagePath, requestImageType } from '../request-images/store.js';
import type { RequestViewProps } from './part.js';

const text = defineText({
  et: {
    none: 'Pilti ei lisatud.',
    alt: 'Pöörduja lisatud pilt',
    open: 'Ava pilt täissuuruses',
    download: 'Laadi pilt alla (HEIC)',
    heicHint: 'HEIC-pilti brauser ei näita; see avaneb pärast allalaadimist.',
  },
  en: {
    none: 'No image attached.',
    alt: 'Image the requester attached',
    open: 'Open the image at full size',
    download: 'Download the image (HEIC)',
    heicHint: 'Browsers can’t show a HEIC image; it opens once downloaded.',
  },
});

/** The image the requester attached: a PNG or JPG shown on the page, a HEIC as a download. */
export async function RequestImage({ deps, request, lang }: RequestViewProps) {
  const t = text[lang];
  const type = await requestImageType(deps.db, request.id);
  if (!type) return <p class="hint">{t.none}</p>;
  const path = requestImagePath(request);

  if (type === 'image/heic') {
    return (
      <p class="request-image">
        <a href={path} download>
          {t.download}
        </a>
        <br />
        <span class="hint">{t.heicHint}</span>
      </p>
    );
  }
  return (
    <figure class="request-image">
      <img src={path} alt={t.alt} />
      <figcaption>
        <a href={path}>{t.open}</a>
      </figcaption>
    </figure>
  );
}
