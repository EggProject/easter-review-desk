# @easter-review-desk/storage

Keep PostgreSQL migrations, sessions, media files and database validation together.

## Public entry

Use `@easter-review-desk/storage/storage` and the public subpaths in `package.json`. The server supplies validated settings and the operation that reads historical batch results. Identity reads database credentials here. Review operations use the media and SQL helpers.

## Add a Desk migration

Keep the issued sources in `src/runtime/migrations.ts` and their SQL helpers unchanged.
Copy a helper into a new module before extending it for later steps. Use a new number for
every correction, format change and independent data update. Never reuse a released number.

1. Append the step and its source list to `reviewMigrations`. Bun embeds each source digest when bundling.
   The source entry point reads the same bytes. Hash the JSON array of UTF-8 sources in list order with SHA-256.
   Step 11 also hashes the concatenated hex digests of that array and the server's batch restoration source.
2. Check the digest independently against the release. Append the number, name and digest to `storage/release.ts`.
3. Record the resulting PostgreSQL schema signature in `storage/validation.ts`.
   Check its tables, constraints, indexes, views and triggers on PostgreSQL and PGlite.
   Extend the key and data checks for that version.
4. Test the upgrade, restart and rollback. Preserve earlier source digests and schema signatures.

The server requires the complete release at startup. Tests can apply a prefix to prepare historical records.
The transaction takes a PostgreSQL advisory lock before reading any history. Keep each statement on that connection.
The first successful check records the adopted count with version 1 of `desk_migration_history`.
An empty store adopts zero steps. Keep the original timestamps and leave adopted checksums null.
Read adopted versions by identifier, even when a legacy server clock moved backwards.
Check conversions when adopting or applying their steps. A legacy upload can carry a zero region
only when its round has the exact UTC timestamp format of the API and follows step 12.
Every startup still checks the history, schema, required fields, keys and references.
A missing boundary or checksum on a new step stops startup.

Step 13 installs the reviewed Better Auth 1.7.32 schema or adopts an exact match.
It also recognizes two earlier layouts that lack all preference fields or only the language field.
Step 14 creates or adopts `desk_attempt` and keeps each count and lock expiry.
Step 15 replaces only the exact value `klasszikus` in `"user".theme` with `eggproject`.
It leaves nulls, other themes, colour modes and languages unchanged.
In `src/storage`, keep `identity-migrations.ts`, `identity-schema.ts`, `schema.ts` and `constraints.ts` unchanged for step 13.
Preserve `attempt-migration.ts` and `schema.ts` for step 14 and `theme-migration.ts` for step 15.

Step 16 adds `extension_connection`. Its checksum covers `extension-connection-migration.ts`
and `schema.ts`. Identify a connection by its issuer and verified JWT ID. Keep the
account and client-resource foreign keys and store the extension ID, expiry and
state. Never store bearer tokens. Check upgrades from both the released fixture
and step 15 before changing this schema.
Compare new versions against the configured adapter and verify adoption before opening authentication.

## Development

Keep migrations in version order. Test each upgrade on PostgreSQL and PGlite. Validate paths before opening files and never log credentials.

Use the pinned Effect guide and keep strict optional fields enabled. Run `mise exec -- bun run test` here to check the public entry through `test/storage.test.ts`. Check the affected server consumers after a change.

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
