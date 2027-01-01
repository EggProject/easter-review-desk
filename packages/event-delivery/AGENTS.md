# @easter-review-desk/event-delivery

Publish committed changes, serve snapshots and collect browser notification reports.

## Public entry

Use `@easter-review-desk/event-delivery/event-delivery` and the public subpaths in `package.json`. The server installs the event handlers and provides one `LiveEvents` and `Arrival` layer for each running Desk. Review operations read the state for a new subscriber.

## Development

Keep publication order and notification deadlines in events. The HTTP adapters live in `src/http/events`. Stage files before taking the write permit. Independent requests prepare their own files concurrently. Never emit a change for a failed write. Test time with `TestClock`.

Use the pinned Effect guide and keep strict optional fields enabled. Run `mise exec -- bun run test` here to check the public entry through `test/event-delivery.test.ts`. Check the affected server consumers after a change.

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
