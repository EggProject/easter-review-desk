# @easter-review-desk/identity

Verify sessions, API keys, OAuth grants and HTML tickets. Return only public preferences.

## Public entry

Use `@easter-review-desk/identity/identity` and the public subpaths in `package.json`. The server mounts authentication, supplies its validated settings and registers MCP tools. The seed command calls the administrator operation from a terminal.

## Development

Open authentication only after the storage migrations commit. OAuth initialization may register resources, but it must leave the schema unchanged.
When changing plugins, models or preference fields, compare the configured PostgreSQL schema in `apps/server/test/auth/preferences/migration.test.ts`.
Release changes to that schema as [new storage migrations](../storage/AGENTS.md#add-a-desk-migration).

Keep Better Auth in the `src/auth` directory. Only a verified key can reach the extension submission callback. Keep secrets out of responses, logs and errors. Test changes with the server access and migration suites.

Use the pinned Effect guide and keep strict optional fields enabled. Run `mise exec -- bun run test` here to check the public entry through `test/identity.test.ts`. Check the affected server consumers after a change.

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
