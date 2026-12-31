# @easter-review-desk/storage

Keep PostgreSQL migrations, sessions, media files and database validation together.

## Public entry

Use `@easter-review-desk/storage/storage` and the public subpaths in `package.json`. The server supplies validated settings and the operation that reads historical batch results. Identity reads database credentials here. Review operations use the media and SQL helpers.

## Development

Keep migrations in version order. Test each upgrade on PostgreSQL and PGlite. Validate paths before opening files and never log credentials.

Use the pinned Effect guide and keep strict optional fields enabled. Run `mise exec -- bun run test` here to check the public entry through `test/storage.test.ts`. Check the affected server consumers after a change.

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
