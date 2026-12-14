# Migrations

One file per ticket, named by UTC timestamp and what it does:

```
20261212T1830_requests.ts
```

```ts
import type { Kysely } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('requests')
    .addColumn('id', 'bigserial', (col) => col.primaryKey())
    .execute();
}
```

- Never edit or rename a migration that is on `main`. Add a new one.
- Every `.ts` file here runs; there is no list to add it to.
- Name the file with the real current UTC time (`date -u +%Y%m%dT%H%M`), not the example's.
- Tests and CI run every migration from an empty database in name order, so a migration that needs another's table must sort after it. Rely only on migrations already on `main`.
- On a database that already has migrations applied, a file that sorts before them still runs.
- Don't insert rows the app depends on: tests empty every table before each test.
- No `down`: the pilot only migrates forward.
