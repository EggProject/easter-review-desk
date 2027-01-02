# @easter-review-desk/ui-alert-dialog

The shared confirmation alert dialog of the web application and the Chrome
extension. It wraps the headless `AlertDialog` of `effect/ui/kit` with the
original alert-dialog structure, data slots, styles and the shared `Button`
from `@easter-review-desk/ui-button/button`. The caller owns whether the
dialog is open and decides when to close it after a decision.

## Public entry

`@easter-review-desk/ui-alert-dialog/alert-dialog` exports:

- `AlertDialog`, a headless `Html.component` around the kit alert dialog. Its
  props are `open`, the already translated `title`, `description`, `cancel`
  and `confirm` texts, an optional `disabled` flag that disables both
  decisions while a confirmation is pending, and an optional `size`
  (`"default"` or `"sm"`, `"default"` by default). Set `finalFocus` to false
  when the caller will focus a different control after closing.
  `AlertDialogEvents.Settled` reports `open` after the transition finishes.
  The dialog emits `AlertDialogEvents.Cancelled` when the cancel button, Escape or a
  close request chooses cancellation, and `AlertDialogEvents.Confirmed` when
  the confirm button is pressed. Each press emits its own decision only.
- `AlertDialogProps`, `AlertDialogEvents` and `AlertDialogSize` schema and type
  exports.

The dialog renders the original parts and keeps their `data-slot` values:
`alert-dialog`, `alert-dialog-portal`, `alert-dialog-overlay`,
`alert-dialog-content`, `alert-dialog-header`, `alert-dialog-title`,
`alert-dialog-description`, `alert-dialog-footer`, `alert-dialog-cancel` and
`alert-dialog-action`. The popup is labelled and described by its title and
description through the kit's `aria-labelledby` and `aria-describedby` wiring.
The cancel button receives `autofocus`, so the kit focuses the least
destructive answer when the dialog opens; both buttons are native buttons of
the shared `Button`, with the original outline cancel and default confirm
variants. A press outside the popup does not close the dialog, and the
disabled state blocks both decisions.

`@easter-review-desk/ui-alert-dialog/alert-dialog.css` holds the styles. The
integrator loads it after the active theme and the shared button styles;
TypeScript sources never import CSS. Selectors are limited to this package's
`.review-desk-alert-dialog-*` classes and use the active theme's variables.

## Usage

```ts
AlertDialog(h, {
  props: {
    open: model.open,
    title: labels.deleteTitle,
    description: labels.deleteHint,
    cancel: labels.cancel,
    confirm: labels.delete,
    disabled: model.pending
  },
  onEmit: {
    Cancelled: () => Message.CancelledDelete(),
    Confirmed: () => Message.ConfirmedDelete(),
    Settled: ({ open }) => open ? undefined : Message.ClosedDialog()
  }
})
```

Store the decision in the parent and close the dialog by passing `open: false`
when the confirmation completes or is refused. All labels and content come
from the caller; the package has no copy of its own.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator` and `TestHost` on the real component and a parent harness. They
cover the labelled and described popup, the focused cancel button, the data
slots, the disabled state, translated label updates, an ignored outside press
and that cancellation and confirmation each communicate only their own
decision. Run the focused test from this package with
`mise exec -- bun run test`.
