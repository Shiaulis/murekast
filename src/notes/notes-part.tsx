import type { Language } from '../i18n.js';
import { ConversationEntry } from '../request-view/conversation-entry.js';
import type { RequestViewProps } from '../request-view/part.js';
import { noteMaxLength, notesOf } from '../requests/notes.js';
import type { RequestRow } from '../requests/tables.js';
import { mayAddNote } from '../requests/work.js';
import { notesPath } from './paths.js';
import { text } from './text.js';

/**
 * In the request view's conversation: the notes, oldest first, each with
 * its author and time, then the form to add one. Notes are internal; the
 * request page never shows them.
 */
export async function RequestNotes({ deps, request, account, lang }: RequestViewProps) {
  const t = text[lang];
  const notes = await notesOf(deps.db, request.id);
  return (
    <div class="request-notes" id="notes">
      <h3>{t.notes}</h3>
      <p class="hint">{t.internal}</p>
      {notes.length === 0 ? (
        <p class="hint">{t.none}</p>
      ) : (
        <ol class="conversation">
          {notes.map((note) => (
            <ConversationEntry kind="note" author={note.authorName} at={note.writtenAt} body={note.body} lang={lang} />
          ))}
        </ol>
      )}
      {mayAddNote(account, request) && <NoteForm request={request} lang={lang} />}
    </div>
  );
}

/** The form to add a note. After a refusal it is shown again with what was typed, and why. */
export function NoteForm(props: { request: Pick<RequestRow, 'id'>; lang: Language; note?: string; error?: string }) {
  const t = text[props.lang];
  return (
    <form method="post" action={notesPath(props.request)} class="note-form">
      {props.error && (
        <p class="error" role="alert">
          {props.error}
        </p>
      )}
      <div class="field">
        <label for="note">{t.note}</label>
        <textarea id="note" name="note" rows={3} maxlength={noteMaxLength} required>
          {props.note ?? ''}
        </textarea>
      </div>
      <button type="submit">{t.add}</button>
    </form>
  );
}
