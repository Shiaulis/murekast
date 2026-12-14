import { sql, type Kysely } from 'kysely';

/**
 * "Send back" and "return" are one thing now: Unassign. The table of
 * requests that came back to the triage list keeps its rows under the new
 * name, with its columns renamed to match, and a request sent back by hand
 * is now `by hand`.
 *
 * Unassigning takes no reason any more: whoever wants to say why writes an
 * ordinary note. `note_id` goes. Nothing written is lost: each reason was
 * always saved as an ordinary note on the request, by its author at that
 * time, and `note_id` only pointed at it, so the notes stay in the
 * conversation as they are.
 */
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('request_returns').renameTo('request_unassignments').execute();
  await db.schema.alterTable('request_unassignments').renameColumn('returned_at', 'unassigned_at').execute();
  await db.schema.alterTable('request_unassignments').renameColumn('sent_by', 'unassigned_by').execute();
  await sql`alter index request_returns_request_id rename to request_unassignments_request_id`.execute(db);
  await sql`alter index request_returns_pkey rename to request_unassignments_pkey`.execute(db);
  await sql`alter sequence request_returns_id_seq rename to request_unassignments_id_seq`.execute(db);
  await db.updateTable('request_unassignments').set({ how: 'by hand' }).where('how', '=', 'sent back').execute();
  await db.schema.alterTable('request_unassignments').dropColumn('note_id').execute();
}
