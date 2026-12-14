import type { Language } from '../i18n.js';
import { priorities } from '../requests/priority.js';
import { priorityText } from '../requests/text.js';
import type { Settings } from '../settings.js';
import { PriorityIcon, TopicIcon } from './icons.js';
import { ImageField, type ImageFieldState } from './image-field.js';
import { text, type RequestFormText } from './text.js';
import { SpamTrap } from './spam-trap.js';
import { OpenedField } from './sent-too-fast.js';
import type { FieldError, FormErrors, FormField, FormValues } from './validation.js';

/**
 * The public request form, in three numbered parts: what it is about (topic
 * and priority, picked from cards), how we reach you, and the details with
 * the image. The image stays the last field: see `limitFormSize`.
 */
export function RequestForm(props: {
  lang: Language;
  settings: Settings;
  values: FormValues;
  errors: FormErrors;
  image?: ImageFieldState;
  /** When the form was first opened, signed (`sent-too-fast.tsx`). */
  opened: string;
}) {
  const { lang, settings, values, errors, image = {}, opened } = props;
  const t = text[lang];
  const p = priorityText[lang];
  const error = (field: FormField) => errorText(t, field, errors[field], settings);
  const hasErrors = Object.keys(errors).length > 0 || image.error !== undefined;

  return (
    <form class="request-form" method="post" action={`/request?lang=${lang}`} enctype="multipart/form-data" novalidate>
      {hasErrors && (
        <p class="error form-errors" role="alert">
          {t.fixErrors}
        </p>
      )}

      <section class="form-part" aria-labelledby="part-about">
        <h2 id="part-about">
          <span class="part-number" aria-hidden="true">1</span>
          {t.partAbout}
        </h2>

        <fieldset class="field choices" {...invalid('topic', error('topic'))}>
          <legend>{t.topic}</legend>
          {error('topic') && (
            <p class="error" id="topic-error">
              {error('topic')}
            </p>
          )}
          <div class="choice-grid">
            {settings.topics.map((topic) => (
              <label class="choice">
                <input
                  type="radio"
                  name="topic"
                  value={topic.key}
                  checked={values.topic === topic.key}
                  {...invalid('topic', error('topic'))}
                />
                <TopicIcon topic={topic.key} />
                <span class="choice-name">{topic.name[lang]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset class="field choices priorities" {...invalid('priority', error('priority'))}>
          <legend>{t.priority}</legend>
          {error('priority') && (
            <p class="error" id="priority-error">
              {error('priority')}
            </p>
          )}
          <div class="choice-grid">
            {priorities.map((priority) => (
              <label class="choice">
                <input
                  type="radio"
                  name="priority"
                  value={priority}
                  checked={values.priority === priority}
                  {...invalid('priority', error('priority'))}
                />
                <PriorityIcon priority={priority} />
                <span>
                  <span class="choice-name">{p[priority].name}</span>
                  <span class="hint">{p[priority].hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </section>

      <section class="form-part" aria-labelledby="part-you">
        <h2 id="part-you">
          <span class="part-number" aria-hidden="true">2</span>
          {t.partYou}
        </h2>
        <Field id="name" label={t.name} error={error('name')}>
          <input type="text" id="name" name="name" value={values.name} autocomplete="name" {...invalid('name', error('name'))} />
        </Field>

        <Field id="email" label={t.email} hint={t.emailHint} error={error('email')}>
          <input
            type="email"
            id="email"
            name="email"
            value={values.email}
            autocomplete="email"
            inputmode="email"
            {...invalid('email', error('email'), { hint: true })}
          />
        </Field>
      </section>

      <section class="form-part" aria-labelledby="part-more">
        <h2 id="part-more">
          <span class="part-number" aria-hidden="true">3</span>
          {t.partMore}
        </h2>

        <Field
          id="description"
          label={t.description}
          hint={t.descriptionHint}
          note={t.noPasswords}
          error={error('description')}
        >
          <textarea
            id="description"
            name="description"
            rows={6}
            {...invalid('description', error('description'), { hint: true, note: true })}
          >
            {values.description}
          </textarea>
        </Field>

        <SpamTrap lang={lang} />
        <OpenedField stamp={opened} />

        {/* Last, so what was typed is sent before it (see `limitFormSize`). */}
        <ImageField lang={lang} {...image} />
      </section>

      <div class="form-send">
        <button type="submit">{t.send}</button>
        <p class="hint">{t.sendNext}</p>
      </div>
    </form>
  );
}

function Field(props: { id: FormField; label: string; hint?: string; note?: string; error?: string; children: unknown }) {
  return (
    <div class="field">
      <label for={props.id}>{props.label}</label>
      {props.hint && (
        <p class="hint" id={`${props.id}-hint`}>
          {props.hint}
        </p>
      )}
      {props.note && (
        <p class="form-note" role="note" id={`${props.id}-note`}>
          {props.note}
        </p>
      )}
      {props.error && (
        <p class="error" id={`${props.id}-error`}>
          {props.error}
        </p>
      )}
      {props.children}
    </div>
  );
}

/**
 * Links a field to its hint, note and error, so a screen reader reads them
 * with it. On a topic or priority card it goes on each radio button too.
 */
function invalid(field: FormField, error: string | undefined, has: { hint?: boolean; note?: boolean } = {}) {
  const describedBy = [has.hint ? `${field}-hint` : '', has.note ? `${field}-note` : '', error ? `${field}-error` : '']
    .filter(Boolean)
    .join(' ');
  return {
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': describedBy || undefined,
  };
}

function errorText(
  t: RequestFormText,
  field: FormField,
  error: FieldError | undefined,
  settings: Settings,
): string | undefined {
  if (!error) return undefined;
  if (error.kind === 'domainNotAllowed') {
    return t.errors.emailDomain(settings.allowedEmailDomains.map((domain) => `@${domain}`).join(', '));
  }
  if (error.kind === 'tooLong') return t.errors.tooLong(error.max);
  if (error.kind === 'invalid' && field === 'email') return t.errors.emailInvalid;
  return t.errors[field];
}
