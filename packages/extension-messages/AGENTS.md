# @easter-review-desk/extension-messages

Define capture requests, replies and limits for the Desk and extension.

## Consumers

The web application and extension decode both directions. The injected content script uses the guard entry. The mark engine uses the shared limits.

## Public entry

`@easter-review-desk/extension-messages/extension-messages` is the public entry. Only the paths listed in `package.json` are public.

The main entry exposes the Desk and runtime decoders. The extension folder owns the envelope, shapes and exact guards. Keep the guard independent of the Effect runtime. Compare it with each schema in the contract tests, including non-enumerable keys and objects without a prototype.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Use the pinned Effect guide and keep strict optional fields enabled.
Run `mise exec -- bun run test` from this package for the public entry checks in
`test/extension-messages.test.ts`. Check a changed wire format with its consumers and the
[contract tests](../contract/AGENTS.md).
