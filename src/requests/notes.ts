import type { Generated } from 'kysely';
import '../accounts/tables.js';
import type { Db } from '../db/database.js';

/**
 * Notes: internal comments on a request that only handlers and operators
 * see, never the requester. Who may write one is decided in `work.ts`; this
 * file only stores and loads them.
 */
export interface RequestNotesTable {
  id: Generated<string>;
  request_id: string;
  author_id: number;
  body: string;
  written_at: Date;
}

declare module '../db/database.js' {
  interface Database {
    request_notes: RequestNotesTable;
  }
}

/** The longest note, in characters. */
export const noteMaxLength = 5000;

/** One note as the request view shows it. */
export interface Note {
  id: string;
  body: string;
  writtenAt: Date;
  authorName: string;
}

/**
 * Saves a note. Call it in the transaction of whatever it belongs to (a
 * status change, sending a request back), so both are saved or neither.
 * The body must already be checked (`checkNote`). Returns the note's id.
 */
export async function insertNote(
  trx: Db,
  note: { requestId: string; authorId: number; body: string; at: Date },
): Promise<string> {
  const saved = await trx
    .insertInto('request_notes')
    .values({ request_id: note.requestId, author_id: note.authorId, body: note.body, written_at: note.at })
    .returning('id')
    .executeTakeFirstOrThrow();
  return saved.id;
}

/** A request's notes, oldest first, with their authors' display names. */
export async function notesOf(db: Db, requestId: string): Promise<Note[]> {
  const rows = await db
    .selectFrom('request_notes')
    .innerJoin('accounts', 'accounts.id', 'request_notes.author_id')
    .select(['request_notes.id', 'request_notes.body', 'request_notes.written_at', 'accounts.display_name'])
    .where('request_notes.request_id', '=', requestId)
    .orderBy('request_notes.written_at')
    .orderBy('request_notes.id')
    .execute();
  return rows.map((row) => ({ id: row.id, body: row.body, writtenAt: row.written_at, authorName: row.display_name }));
}

/**
 * A note as typed, checked: trimmed, and `empty` when nothing but spaces
 * was typed, `too long` past `noteMaxLength`.
 */
export function checkNote(typed: string): { ok: true; body: string } | { ok: false; why: 'empty' | 'too long' } {
  const body = typed.trim();
  if (body === '') return { ok: false, why: 'empty' };
  if (body.length > noteMaxLength) return { ok: false, why: 'too long' };
  return { ok: true, body };
}
