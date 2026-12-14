import { defineText, type Language } from '../i18n.js';
import { acceptedFiles } from '../request-images/kind.js';
import { maxImageBytes, type ImageError } from './image-upload.js';

const text = defineText({
  et: {
    label: 'Pilt (kui soovid)',
    hint: 'PNG, JPG või HEIC, kuni 10 MB. Näiteks ekraanipilt veast.',
    chooseAgain: 'Vali pilt uuesti: brauser ei jäta seda pärast viga meelde.',
    errors: {
      tooLarge: 'Pilt on liiga suur: kõige rohkem 10 MB.',
      wrongType: 'Lisa pilt PNG, JPG või HEIC vormingus.',
    },
  },
  en: {
    label: 'Image (optional)',
    hint: 'PNG, JPG or HEIC, up to 10 MB. For example a screenshot of the error.',
    chooseAgain: 'Choose the image again: the browser doesn’t keep it after an error.',
    errors: {
      tooLarge: 'The image is too large: at most 10 MB.',
      wrongType: 'Attach a PNG, JPG or HEIC image.',
    },
  },
});

/** What the image field shows when the form comes back: why the image was refused, and whether one was chosen. */
export interface ImageFieldState {
  error?: ImageError;
  /** An image was sent, but the form is shown again, so the browser has dropped it. */
  chooseAgain?: boolean;
}

/** The request form's one optional image. It comes last, so the typed fields are sent before it. */
export function ImageField(props: { lang: Language } & ImageFieldState) {
  const t = text[props.lang];
  const describedBy = ['image-hint', props.chooseAgain ? 'image-again' : '', props.error ? 'image-error' : '', 'image-too-large']
    .filter(Boolean)
    .join(' ');
  return (
    <div class="field">
      <label for="image">{t.label}</label>
      <p class="hint" id="image-hint">
        {t.hint}
      </p>
      {props.error && (
        <p class="error" id="image-error">
          {t.errors[props.error]}
        </p>
      )}
      {props.chooseAgain && (
        <p class="hint choose-again" id="image-again">
          {t.chooseAgain}
        </p>
      )}
      <input
        type="file"
        id="image"
        name="image"
        accept={acceptedFiles}
        aria-invalid={props.error ? 'true' : undefined}
        aria-describedby={describedBy}
      />
      {/* Empty until the script below finds a too-large image; filled, not shown, so it is read out. */}
      <p class="error" id="image-too-large" aria-live="polite" data-message={t.errors.tooLarge}></p>
      <script dangerouslySetInnerHTML={{ __html: imageFieldScript }} />
    </div>
  );
}

/**
 * The form's one page script: checks the chosen image's size in the browser,
 * so a phone doesn't upload a file only to have it refused. A too-large file
 * is cleared and the warning written into a live region, so it is read out. Without the script the server still
 * refuses it (see `checkPostedImage`). The page may run it because `src/protection.ts`
 * allows its exact text; a change here needs nothing else.
 */
export const imageFieldScript = `(() => {
  const input = document.getElementById('image');
  const warning = document.getElementById('image-too-large');
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    const tooLarge = Boolean(file && file.size > ${maxImageBytes});
    warning.textContent = tooLarge ? warning.dataset.message : '';
    if (tooLarge) {
      input.value = '';
      input.setAttribute('aria-invalid', 'true');
    } else if (!document.getElementById('image-error')) {
      input.removeAttribute('aria-invalid');
    }
  });
})();`;
