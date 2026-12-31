# @easter-review-desk/frame-messages

Define messages and binding receipts exchanged by the Desk and an HTML frame.

## Consumers

The frame bootstrap, web client, mark engine and server share the binding path, typed messages and receipt checks.

## Public entry

`@easter-review-desk/frame-messages/frame-messages` is the public entry. Only the paths listed in `package.json` are public.

The main entry exports the types and runtime schemas in frame/messages.ts. Preserve the receipt length check before JSON decoding and the path encoding of each archive member.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Use the pinned Effect guide and keep strict optional fields enabled.
Run `mise exec -- bun run test` from this package for the public entry checks in
`test/frame-messages.test.ts`. Check a changed wire format with its consumers and the
[contract tests](../contract/AGENTS.md).
