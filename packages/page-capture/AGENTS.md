# @easter-review-desk/page-capture

Capture a page for a mark and match the reply to its request.

## Consumers

The web application checks the bridge and crops marks. Chrome supplies the
worker and content callbacks. Tab drafts request a picture for the active tab.

## Public entry

`@easter-review-desk/page-capture/page-capture` is the public entry.
Import only paths listed in `package.json`.

Keep the web bridge in `lib`, the Desk handlers in `capture` and the live
overlay and capture protocol in `live/capture`. Keep both injected scripts
free of Effect. Validate the sender, tab, URL and message before returning an
image. Use the existing message schemas and guard tests.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Keep strict optional fields enabled. Use the pinned Effect guide.
Run `mise exec -- bun run test` from this package for the public entry checks
in `test/page-capture.test.ts`. Check the affected browser cases with the built extension.
