# @easter-review-desk/ui-ok-question

The shared confirmation before a picture is accepted as OK, used by the web
application and the Chrome extension. It chooses the translated question
from the picture's comment and mark state and composes the shared
`@easter-review-desk/ui-alert-dialog` with the original structure, accessible
relationship, pending lock and close-settled reporting. The caller supplies
every localized text and handles the typed outcomes; the package carries no
translation, storage or network access.

## Public entry

`@easter-review-desk/ui-ok-question/ok-question` exports:

- `OkQuestionLabels`, its schema and type:
  - `clearComment`: the question when the picture has no user marks.
  - `clearBoth`: the question when the picture has both a comment and user
    marks, already formatted with the count by the caller.
  - `clearMarks`: the question when the picture has user marks but no
    comment, already formatted with the count by the caller.
  - `clearHint`: the shared description of the confirmation.
  - `cancel` and `confirm`: the two button texts.
- `OkQuestionProps`, its schema and type:
  - `open`: whether the confirmation is open.
  - `comment`: optional flag, false by default, whether the picture has a
    comment.
  - `marks`: optional count, zero by default, of the picture's user marks.
  - `pending`: optional flag, false by default. True disables both answers
    while the acceptance is in flight.
  - `labels`: `OkQuestionLabels`.
- `OkQuestionEvents`, its schema and type:
  - `Cancelled()` when the dialog is dismissed while not pending.
  - `Confirmed()` when the confirm answer is pressed while not pending.
  - `Settled({ open })` when the shared dialog's open or close transition
    finishes. A parent that moves focus after closing does so when `open` is
    false, matching the original `focusAfter` callback.
- `OkQuestion`, the schema-backed Effect UI component. It renders the shared
  `AlertDialog` with `finalFocus: false`, so the kit does not return focus
  by itself and the parent can direct focus after the settled close.

The question is `clearComment` when there are no marks, `clearBoth` when
there are marks and a comment, and `clearMarks` otherwise. Cancellation and
confirmation each report only their own outcome; both are blocked while
`pending` is true and the cancel button keeps the shared dialog's initial
focus. Updating labels while open updates the question, description and
buttons without closing.

## Styles

`@easter-review-desk/ui-ok-question/ok-question.css` is the package's
stylesheet entry and holds no rules, because the component composes the
shared `AlertDialog` and adds no element or style of its own. The integrator
loads it beside the alert-dialog and button sheets; TypeScript sources never
import CSS.

## Usage

```ts
OkQuestion(h, {
  props: {
    open: model.open,
    comment: Boolean(frame.note),
    marks: userMarks,
    pending: model.pending,
    labels: {
      clearComment: translate("editors.batch.clearComment"),
      clearBoth: translate("editors.batch.clearBoth", { count: marks }),
      clearMarks: translate("editors.batch.clearMarks", { count: marks }),
      clearHint: translate("editors.batch.clearHint"),
      cancel: translate("editors.cancel"),
      confirm: translate("editors.batch.confirmDelete")
    }
  },
  onEmit: {
    Cancelled: () => Message.CancelledAccept(),
    Confirmed: () => Message.ConfirmedAccept(),
    Settled: ({ open }) =>
      open ? undefined : Message.CloseAcceptAndFocus()
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real component and a parent
harness. They cover the composed alert dialog's roles, slots, labels,
initial focus and disabled final focus; the three question variants and live
label changes; separate cancelled and confirmed outcomes; the pending lock
on both answers; and settled reports for the open and closed transitions
after manual transition answers. Run the focused test from this package
with `mise exec -- bun run test`.
