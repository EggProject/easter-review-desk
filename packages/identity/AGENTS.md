# @easter-review-desk/identity

Verify sessions, API keys, OAuth grants and HTML tickets. Return only public preferences.

## Public entry

Use `@easter-review-desk/identity/identity` and the public subpaths in `package.json`. The server mounts authentication, supplies its validated settings and registers MCP tools. The seed command calls the administrator operation from a terminal.

## Development

Open authentication only after the storage migrations commit. OAuth initialization may register resources, but it must leave the schema unchanged.
When changing plugins, models or preference fields, compare the configured PostgreSQL schema in `apps/server/test/auth/preferences/migration.test.ts`.
Release changes to that schema as [new storage migrations](../storage/AGENTS.md#add-a-desk-migration).

Use the OAuth provider already installed by the MCP plugin. Keep MCP discovery
limited to its existing scopes. The extension's client ID is `review-desk-extension@`
followed by the canonical Desk origin. It has exactly one resource on that origin,
`/api/extension`. Reject mismatched clients or links at startup. Never repair them
by granting another resource. Only a Desk-managed public client with two valid
Chrome callbacks can pick up new registered origins. Update its callbacks and
revoke connections from retired IDs in the same transaction.

Require the exact Chrome origin and callback pair and an S256 proof. The public
client uses only the authorization code grant. Return the account ID and email
only for the extension. Verify the signed JWT and persist its connection before
returning the response. A failed or skipped insert must withhold the token.

Keep Better Auth in the `src/auth` directory. Only a verified key can reach the extension submission callback. Keep secrets out of responses, logs and errors. Test changes with the server access and migration suites.

Use the pinned Effect guide and keep strict optional fields enabled. Run `mise exec -- bun run test` here to check the public entry through `test/identity.test.ts`. Check the affected server consumers after a change.

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
