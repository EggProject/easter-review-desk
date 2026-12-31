# @easter-review-desk/domain-schemas

Define the shared review, decision, session, media, mark, language and submission data.

## Consumers

The HTTP, MCP, frame and capture contracts use these definitions. The clients, server, translation tools and mark engine also read domain values directly.

## Public entry

`@easter-review-desk/domain-schemas/domain-schemas` is the public entry. Only the paths listed in `package.json` are public.

The main entry exports Language. The domain folder holds individual schemas, including the shared decision fields, review list and timestamp. The config module validates config.json before publishing the frozen values. Keep transport-specific wrappers in the corresponding contract.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Use the pinned Effect guide and keep strict optional fields enabled.
Run `mise exec -- bun run test` from this package for the public entry checks in
`test/domain-schemas.test.ts`. Check a changed wire format with its consumers and the
[contract tests](../contract/AGENTS.md).
