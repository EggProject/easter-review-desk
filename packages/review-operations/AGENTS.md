# @easter-review-desk/review-operations

Save and query reviews, marks, decisions, tasks and submissions.

## Public entry

Use `@easter-review-desk/review-operations/review-operations` and the public subpaths in `package.json`. The server and event delivery use these operations. The server also supplies the historical batch reader to the storage migration.

## Development

Keep operations in their corresponding review, submission, query or task directory. Validate archive entries and pictures before publishing files. Check extension targets against committed data in the write transaction. The submission-access package owns the policy.

Use the pinned Effect guide and keep strict optional fields enabled. Run `mise exec -- bun run test` here to check the public entry through `test/review-operations.test.ts`. Check the affected server consumers after a change.

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
