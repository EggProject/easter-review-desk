# @easter-review-desk/ui-tabs

Pass the selected value and the ordered entries to the Effect UI kit's `Tabs`.
Supply `TabsRoot`, `TabsList`, `TabsTrigger` and `TabsContent` to its parts.
The kit manages focus, activation and the lifetime of mounted panels. Update
the caller's value on `Selected` to expose the requested panel.

Import the public builders from `@easter-review-desk/ui-tabs/tabs`. Load
`@easter-review-desk/ui-tabs/tabs.css` once after the theme. Keep translated content
and application events in the caller. The shared source has no browser extension dependency.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
Run `mise exec -- bun run test` from this package.
