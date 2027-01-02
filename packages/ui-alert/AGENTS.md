# @easter-review-desk/ui-alert

`@easter-review-desk/ui-alert/alert` exposes the alert, title, description and
action builders. The caller provides translated content and handles events.
Keep the alert role and all four variants. Load
`@easter-review-desk/ui-alert/alert.css` after the active theme and take the
warning, danger and destructive colors from its status tokens.

`AlertStatusIcon` draws the success check or error mark next to a translated
message. It is decorative. Keep the text accessible without the icon.

Follow the [project rules](../../AGENTS.md) and [review checklist](../../REVIEW.md).
Run `mise exec -- bun run test` here to check each variant and dismissal.
