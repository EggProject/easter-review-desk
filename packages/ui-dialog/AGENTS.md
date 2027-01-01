# @easter-review-desk/ui-dialog

The shared confirmation dialog of the web application and the Chrome
extension. `src/dialog.ts` exports `DeskDialog`, an Effect UI component built
on the kit's `Dialog` and the shared `Button` from
`@easter-review-desk/ui-button/button`. `src/dialog.css` styles its backdrop,
viewport, popup, title, description and action row with the active theme's CSS
variables. Clients import the stylesheet themselves; no TypeScript file imports
CSS.

## Public entry

Mount `DeskDialog` with
`BrowserHost.mount(DeskDialog, { trigger, title, description, cancel, confirm }, root)`.
The five props are non-empty, already translated text, so the package has no
copy of its own. The closed dialog opens from its trigger button, labels and
describes the popup through the kit's title and description parts, focuses the
cancel button, keeps Tab and Shift+Tab between its two buttons, and closes on
cancel, confirm, Escape or an outside press, returning focus to the trigger.
It emits no events and changes no business data.

## Rules

Keep the kit's composition (`portal`, `backdrop`, `viewport`, `popup`, `title`,
`description`, `close`) and its browser behaviour; do not add focus management
of your own. Scope every selector to this package's `desk-dialog-*` classes and
use the active theme's tokens rather than literal colours. Do not add dialog
variants or default text. Follow the root [AGENTS.md](../../AGENTS.md) and
[REVIEW.md](../../REVIEW.md). Run a focused test from this package with
`mise exec -- bun run test`.
