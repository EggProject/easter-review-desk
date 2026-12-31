# @easter-review-desk/desk-navigation

Resolve Desk links and reconstruct the item shown for a saved decision. The web application
and browser fixtures use this package with the current review state.

## Public entry

Use `@easter-review-desk/desk-navigation/desk-navigation` for `initialScreenFromSearch`,
`archivedReview` and `useArchivedReview`. The manifest names the other supported imports.

## Responsibilities

- Resolve the search string against the supplied snapshot in `src/history.ts`. An unknown
  review opens the inbox. A direct review link opens the current round.
- Match the review and the exact archived round in `src/lib/navigation`. Use the saved decision's
  title, issue and session with that round's submission time, content, markers and media paths.
  Cancel an obsolete request on navigation.
- Keep shortcut handling in `src/hooks` and search in `src/lib/search`.
- Keep the screen components and controls in the web application. The state package must be
  able to apply an event without a navigation dependency.

## Checks

Follow the [project rules](../../AGENTS.md) and [review rules](../../REVIEW.md).
Use `mise exec -- bun run test` from this package. The public entry tests are in
`test/desk-navigation.test.ts`. Check direct links and saved decisions manually in Chrome
and in the [archive suite](../test-kit/browser/app-routes/archive.spec.ts) on the same build.
