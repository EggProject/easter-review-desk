# @easter-review-desk/tab-drafts

Keep live marks, pictures, notes and submission targets separate for each
open browser tab.

## Consumers

The Chrome adapter provides tab events and operations. The extension panel
renders the active snapshot and invokes its actions.

## Public entry

`@easter-review-desk/tab-drafts/tab-drafts` is the public entry.
Import only paths listed in `package.json`.

Use the numeric tab identifier for ownership. Keep a draft across reloads
of the same URL. Clear it on navigation or closure. Keep submissions and
stream handling in `live/submit`. Inject browser operations and the Desk
connection so the state controller has no Chrome dependency.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Keep strict optional fields enabled. Use the pinned Effect guide.
Run `mise exec -- bun run test` from this package for the public entry checks
in `test/tab-drafts.test.ts`. Check the affected browser cases with the built extension.
