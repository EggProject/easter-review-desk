# @easter-review-desk/extension-sign-in

Resolve the saved Desk address and account for the extension. Keep credentials
on their own origin. The application supplies the current key adapter.

## Consumers

Options and the side panel follow language and theme preferences. Tab drafts
use the connection for submissions and the event stream. Capture checks the
saved origin before a page can request a picture.

## Public entry

`@easter-review-desk/extension-sign-in/extension-sign-in` is the public entry.
Import only paths listed in `package.json`.

Keep address storage and origin validation independent of Chrome and Effect.
The configuration folder decodes the build settings. Preferences follow the
active connection. Never store a credential on an unverified origin.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Keep strict optional fields enabled. Use the pinned Effect guide.
Run `mise exec -- bun run test` from this package for the public entry checks
in `test/extension-sign-in.test.ts`. Check the affected browser cases with the built extension.
