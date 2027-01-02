# @easter-review-desk/ui-batch-result

The summary of the results of a batch review, shared by the web application
and the Chrome extension. It replaces the React `BatchDecision` over the
shared `@easter-review-desk/ui-batch-parts`, `@easter-review-desk/ui-button`
and `@easter-review-desk/ui-decided-frames` packages. The package has no
network access, no Chrome dependency, no runtime and no translations. The
caller supplies the displayed review, the localized labels and formatters,
the lock flags and the selection, and handles the typed events.

## Files

- `src/batch-result.ts` is the public entry: the label and event schemas,
  the `BatchResult` view function, the event dispatcher and the options
  interface.
- `src/batch-result.css` holds the scoped styles.
- `test/batch-result.test.ts` mounts the real view in a parent harness and
  checks the progress, the buttons, the remaining sentence, the composed
  decided frames list and the typed events.

## Public entry

`@easter-review-desk/ui-batch-result/batch-result` exports:

- `BatchResultLabels`: `{ restOk, finish, decided }`. `restOk` and `finish`
  are the two action labels; `decided` is the shared
  `DecidedFramesLabels` of the decided frames list, including its verdict
  badge texts.
- `BatchResultEvents`, a tagged enum of:
  - `RequestedAcceptRemaining()` when the reviewer asks to approve every
    remaining frame.
  - `RequestedFinish()` when the reviewer asks to finish the review.
  - `SelectedFrame({ frame })` when a decided frame is chosen for returning
    to the editor.
- `BatchResultOptions` and `BatchResult(h, options)`, an `h`-first view
  function. The options are `review` (`BatchReview`), optional `selectedId`,
  `selectionDisabled`, optional `blocked` and `busy`, the localized
  `progressLabel`, `labels`, the formatters `formatRemaining(open)`,
  `formatReviewed(count)`, `formatWidth(width)`,
  `formatFrameLabel(page, width)`, `formatZoomLabel(label)` and
  `formatReturnLabel(page, width)`, an optional `key` and the optional typed
  `onEmit`. `onEmit` accepts either one callback or one handler per tag.

## Behaviour

The view renders the original column: the shared `BatchProgress` with the
caller's progress label, the outline approve-remaining button with
`focusableWhenDisabled` and its `aria-disabled` opacity, the remaining-image
paragraph built from `formatRemaining(open)`, the default finish button and
the shared `DecidedFrames` list. `open` is the count from `batchProgress`.
The approve-remaining button is disabled while `open` is zero or while
`blocked` or `busy` is set; the finish button is disabled while `open` is
positive or while `blocked` or `busy` is set. A disabled button emits
nothing. `selectionDisabled` is forwarded to the decided frames list as
`selectionDisabled || busy`, so a busy bulk approval or finish disables the
return buttons while thumbnails still zoom; `blocked` locks only the two
actions and leaves the selected frame list to the caller's selection flag.
The decided frames list is mounted with the caller's formatters and labels
and its frame selection is reported as `SelectedFrame`.

The parent owns both writes and the selection. On `RequestedAcceptRemaining`
it sends the `ok` result write for every unapproved frame, applies the saved
frames and shows `saveFailed` on failure. On `RequestedFinish` it sends the
batch finish request, applies the decision, shows `decisionSaved` or
`decisionFailed`, and opens the next screen after calling the finish
callback. The parent also supplies `blocked` from its leave guard and `busy`
while a close or bulk approval is pending. The package starts no request and
holds no state.

## Styles

`@easter-review-desk/ui-batch-result/batch-result.css` holds the scoped
styles. The integrator loads it after the active theme and the stylesheets of
the shared batch parts, button and decided frames packages; TypeScript
sources never import CSS. Selectors stay within this package's
`.review-desk-batch-result*` classes. The rules reproduce the root column
gap, the paragraph margin reset and the disabled approve button opacity. No
literal colour and no global selector is added.

## Usage

```ts
BatchResult(h, {
  review,
  selectedId: batch.selected?.id,
  selectionDisabled: !free,
  blocked: guardState !== "free",
  busy,
  progressLabel: batchProgressLabel(review, t),
  labels: {
    restOk: t("editors.batch.restOk"),
    finish: t("editors.batch.finish"),
    decided: {
      returnToEditor: t("editors.batch.return"),
      close: t("editors.close"),
      noneReviewed: t("editors.batch.noneReviewed"),
      verdict: {
        ok: t("editors.batch.ok"),
        needsChange: t("editors.batch.needsChange")
      }
    }
  },
  formatRemaining: (open) => t("editors.batch.remaining", { count: open }),
  formatReviewed: (count) => t("editors.batch.reviewed", { count }),
  formatWidth: (width) => t("editors.pixels", { width }),
  formatFrameLabel: (page, width) => t("editors.frame", { page, width }),
  formatZoomLabel: (label) => t("editors.zoom", { label }),
  formatReturnLabel: (page, width) =>
    t("editors.batch.returnLabel", { page, width }),
  onEmit: {
    RequestedAcceptRemaining: () => Message.AcceptRemainingRequested(),
    RequestedFinish: () => Message.FinishRequested(),
    SelectedFrame: ({ frame }) => Message.SelectedDecidedFrame({ frame })
  }
})
```

The parent supplies every localized text, stores the selection and performs
the writes; the summary starts no request.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator` and `TestHost` on the real view inside a parent
harness. They cover the progress and its label, the remaining sentence, the
approve and finish button states, the decided frames list with its selection
and zoom dialog, disabled and locked actions, busy and selection flags, the
empty decided state, label updates, callback and per-tag handlers, and the
typed event schemas. Run the focused test from this package with
`mise exec -- bun run test`.
