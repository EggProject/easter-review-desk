# @easter-review-desk/ui-table

The decisions table uses native table, section, row and cell elements. Wrap `Table`
in `TableContainer` to scroll wide columns without moving the page. Put each
column name in `TableHead`. Attach row events and selection to `TableRow`.

Import the public builders from `@easter-review-desk/ui-table/table`. Load
`@easter-review-desk/ui-table/table.css` once after the theme. Keep translated content
and application events in the caller. The shared source has no browser extension dependency.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
Run `mise exec -- bun run test` from this package.
