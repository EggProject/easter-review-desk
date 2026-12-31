# @easter-review-desk/submission-access

Use `@easter-review-desk/submission-access/targets` to build the shared Desk directory and check a submission against it. Review operations supply current reviews and committed submissions from the same Desk. Never include a private draft or use a client-supplied list.

The server supplies the permissions of the authenticated caller. A browser extension may select any combination of current targets or leave both out. An unavailable target rejects the whole submission. Desk users can introduce labels. Reassignment always needs at least one target.

Keep the policy in `src/targets.ts`. Run `bun run test` here to check it through the public entry in `test/targets.test.ts`.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
