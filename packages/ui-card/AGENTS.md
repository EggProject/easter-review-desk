# @easter-review-desk/ui-card

Use `@easter-review-desk/ui-card/card` to compose a card with a header, title,
description, action, content and footer. Pass the HTML vocabulary to each part
and add children with the returned builder. The parent owns labels and actions.

Import `@easter-review-desk/ui-card/card.css` after the theme. Keep spacing and
the default and small sizes inside the card. Preserve the slots used by the
theme and the header layout.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
Run `mise exec -- bun run test` here to check both sizes and the parent action.
