# @easter-review-desk/chrome-integration

Connect the Chrome extension worker, content scripts and panel to the Desk
connection, capture handlers and tab drafts.

## Consumers

The extension starts the worker and content scripts from WXT entry points.
Options use local storage and the side panel observes Chrome tab changes.

## Public entry

`@easter-review-desk/chrome-integration/chrome-integration` is the public entry.
Import only paths listed in `package.json`.

The worker registers the live script. Keep the two content entry points
separate from the worker and panel so pages load only the bridge or overlay
they need. Stop observers and disconnect ports when a panel closes. Check
the built extension in a separate Chrome profile.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Keep strict optional fields enabled. Use the pinned Effect guide.
Run `mise exec -- bun run test` from this package for the public entry checks
in `test/chrome-integration.test.ts`. Check the affected browser cases with the built extension.
