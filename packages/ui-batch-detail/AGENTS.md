# @easter-review-desk/ui-batch-detail

The detailed view of one frame of a batch review, shared by the web
application and the Chrome extension. It replaces the React `FrameDetail`
and the editor part of `useBatchDetail` over the shared
`@easter-review-desk/ui-frame-picture`,
`@easter-review-desk/ui-picture-mark-form`,
`@easter-review-desk/ui-frame-comment`,
`@easter-review-desk/ui-ok-question`, `@easter-review-desk/ui-batch-parts`,
`@easter-review-desk/ui-button`, `@easter-review-desk/ui-kbd` and
`@easter-review-desk/ui-pixel-width` packages. The package has no network
access, no Chrome dependency, no runtime and no translations. The caller
supplies the review snapshot, the controlled drafts, the labels, the keys
and the formatters, and handles the typed events.

## Files

- `src/batch-detail.ts` is the public entry: the draft, label and event
  schemas, the internal `BatchDetailShell` component with the local question,
  picture-settlement, focus and keyboard state, and the `BatchDetail` view
  function that resolves the frame labels and mounts the shell.
- `src/batch-detail.css` holds the scoped styles.
- `test/batch-detail.test.ts` mounts the real view in a parent harness with
  controlled drafts and checks the DOM, the keyboard, the focus, the question
  outcomes and the typed events.

## Public entry

`@easter-review-desk/ui-batch-detail/batch-detail` exports:

- `BatchDetailMark`: `{ frameId, note, rect, pen }`, the draft of a new mark.
  `rect` is a `MarkerRect` or `null` until a box is drawn; `pen` is the
  shared `MarkPen`.
- `BatchDetailEdit`: `{ frameId, id }`, the id of the user mark being edited.
- `BatchDetailNote`: `{ frameId, text }`, the draft of the frame comment.
- `BatchDetailQuestionLabels`: the fixed `clearComment`, `clearHint`, `cancel`
  and `confirm` texts of the acceptance question. The counted question texts
  are built with the caller's `formatClearBoth(count)` and
  `formatClearMarks(count)`.
- `BatchDetailLabels`: `{ ok, change, needsChange, markNote, drawHint,
  comment, markList, question }`. `comment` is the shared
  `FrameCommentLabels`, `markList` is the shared `PictureMarkListLabels`, and
  `question` is `BatchDetailQuestionLabels`. `ok` is used both for the
  approve button and the `ok` verdict badge.
- `BatchDetailEvents`, a tagged enum of:
  - `ChangedMark({ mark })`, `ChangedEdit({ edit })` and
    `ChangedNote({ note })`, each with the new draft or `null`, whenever the
    view edits or cancels a draft. The parent stores the draft and passes it
    back.
  - `RequestedFocusDetail()` when the view asks the parent to focus the
    detail container, after cancelling a draft, closing the question, or
    pressing Escape while a draft is open.
  - `RequestedAdvance({ frameId })` when an accepted frame may be left: after
    a direct accept succeeds, after the question closes following a
    successful confirm, or when the close transition of the question ends.
    The parent selects the next open frame or focuses the detail.
  - `RequestedSaveNote({ frameId, note })` for a non-empty comment draft.
  - `RequestedSaveMark({ frameId, note, rect, pen })` for a mark with a box
    and a non-empty note.
  - `RequestedUpdateMark({ reviewId, frameId, markerId, change })` for a
    mark-list edit save.
  - `RequestedDeleteMark({ reviewId, frameId, markerId })` for a mark-list
    delete while the detail is not locked.
  - `RequestedAccept({ frameId })` for a direct accept or a confirmed
    question. The parent sends the `ok` result write.
- `BatchDetailOptions` and `BatchDetail(h, options)`, an `h`-first view
  function. The options are `review` (`BatchReview`), `frame`, the controlled
  `mark`, `edit` and `note` drafts (omitted or `null` when absent), optional
  `pending`, the configured `acceptKey`, `editKey` and `cancelKey`, `labels`,
  the formatters `formatWidth(width)`, `formatFrameLabel(page, width)`,
  `formatMarkTarget(n, label)`, `formatMarkText(n)`,
  `formatMarkEditLabel(n)`, `formatMarkDeleteLabel(n)`,
  `formatClearBoth(count)` and `formatClearMarks(count)`, an optional `key`
  and the optional typed `onEmit`.

## Behaviour

The view keeps the original structure and the shared controls:

- The root carries `data-frame-id` and the page heading `page · width`, the
  shared `Verdict` badge, and a fieldset wrapped around `FramePicture` that is
  disabled while `pending`. The fieldset contains the shared picture, overlay
  and mark list, the approve and change buttons with their Lucide check and
  pencil icons and uppercase `Kbd` hints, and the shared `PictureMarkForm`
  while waiting and a mark draft exists. `FrameComment` follows outside the
  fieldset and `OkQuestion` stays mounted for the confirmation.
- The picture starts in the loading state until `FramePicture` reports
  `PictureSettled` on load or error. The approve and change buttons are
  disabled while loading, and the approve button is also disabled while any
  draft or pending request locks the detail. The change button is disabled
  while a mark draft, a mark edit or a pending request exists. The approve
  button opens the confirmation when the frame has a note or user picture
  marks, and otherwise emits `RequestedAccept` directly. The change button or
  the edit key starts a mark draft with the default mark color and the
  rectangle shape, and the form focuses its note field on mount.
- Drawing updates the mark draft rectangle and focuses the note field again,
  including after a finished drag below the minimum size. Editing the note,
  color or shape emits the changed mark. Saving a mark with a rectangle and a
  non-empty note emits `RequestedSaveMark`; cancelling clears the draft and
  requests focus. The mark list's edit, update and delete actions are
  guarded exactly like the original: edit opens only while no mark draft or
  pending request exists; update is ignored while pending; delete is ignored
  while any draft or pending request locks the detail.
- Typing the frame comment emits `ChangedNote`, comparing the trimmed text
  with the saved note so a whitespace-only edit clears the draft while the
  shared `FrameComment` keeps showing the typed whitespace. Saving a
  non-empty draft emits `RequestedSaveNote`; cancelling clears the draft and
  requests focus. The shared `FrameComment` still handles the configured
  cancel key inside its dirty textarea.
- The configured accept and edit keys work as unmodified case-insensitive
  document keys while the event is not prevented, not editable and not modal,
  ignores repeats, Meta and Control, and allows Alt only with a symbol. Escape
  with an open draft clears the mark draft, else the edit draft, else the note
  draft and requests focus; while `pending`, Escape clears nothing and only
  requests focus. The shared controls keep their own cancel keys inside
  fields and vehicles.
- The confirmation's `open`, comment flag and user mark count are local to
  the shell. It stores the question's clear texts from the current labels and
  mark count. Confirming emits `RequestedAccept`; after the parent applies the
  accepted frame (verdict `ok`, no note and no user marks on the frame) the
  shell closes the question, and after the question's close transition
  settles it emits `RequestedAdvance`. Cancelling closes the question and
  after its close transition emits `RequestedFocusDetail`. A failed request
  leaves the question open with the draft and frame unchanged and allows a
  retry. For a direct accept, applying the accepted frame emits
  `RequestedAdvance`; a rejected direct request resets the accept state when
  `pending` turns from true to false, enabling a retry.

The parent owns every write, the review snapshot, optimistic updates,
notifications, the focus target, the leave-guard draft report and the advance
selection. On `RequestedSaveNote`, on success replace the frame with the
saved response and clear the note draft; on failure keep the draft and show
the original `saveFailed` notification. On `RequestedSaveMark`, on success
upsert the saved marker, set the frame verdict to `change`, clear the mark
draft and focus the detail; on failure keep the draft and show the same
notification. On `RequestedUpdateMark`, on success replace the marker, clear
the edit draft and focus the detail. On `RequestedDeleteMark`, on success
remove the marker and, when the frame has no note and no remaining user
marker, replace the frame with its unreviewed `{ id, page, shot }` form. On
`RequestedAccept`, send `{ verdict: "ok" }`; on success replace the frame,
filter the frame's user markers, and clear `pending` after or together with
the accepted frame update so the shell sees the accepted state; on failure
leave the frame and drafts unchanged, clear `pending` and show the
notification. Report the draft to the leave guard while any draft or
`pending` is active and lock the width and frame selection in the parent as
the original `useBatchFrames` does.

## Styles

`@easter-review-desk/ui-batch-detail/batch-detail.css` holds the scoped
styles. The integrator loads it after the active theme and the stylesheets of
the shared frame picture, picture mark overlay, picture mark list, picture
mark form, frame comment, ok question, button, kbd and pixel width packages;
TypeScript sources never import CSS. Selectors stay within this package's
`.review-desk-batch-detail-*` classes. The rules reproduce the root column
gap and minimum width, the wrapping header gap, the heading reset, the
`display: contents` fieldset, the pointer cursor and inline-end key padding
of the two buttons, the outline button's inset input ring and small shadow,
its combined focus ring, the 1 rem icon size and the shifted key hint. No
literal colour and no global selector is added.

## Usage

```ts
BatchDetail(h, {
  review,
  frame,
  mark: model.mark,
  edit: model.edit,
  note: model.note,
  pending: model.pending,
  acceptKey: config.keys.accept,
  editKey: config.keys.edit,
  cancelKey: config.keys.cancel,
  labels: {
    ok: t("editors.batch.ok"),
    change: t("editors.batch.change"),
    needsChange: t("editors.batch.needsChange"),
    markNote: t("editors.mark.note"),
    drawHint: t("editors.batch.draw"),
    comment: {
      title: t("editors.batch.comment"),
      hint: t("editors.batch.commentHint"),
      save: t("editors.batch.saveComment"),
      cancel: t("editors.cancel")
    },
    markList: {
      title: t("editors.mark.title"),
      empty: t("editors.batch.noMarks"),
      agent: t("author.agent"),
      user: t("author.user"),
      edit: t("editors.mark.edit"),
      delete: t("editors.mark.delete"),
      color: t("editors.mark.color"),
      colorNames,
      shape: t("editors.mark.shape"),
      shapeNames,
      save: t("editors.save"),
      cancel: t("editors.cancel")
    },
    question: {
      clearComment: t("editors.batch.clearComment"),
      clearHint: t("editors.batch.clearHint"),
      cancel: t("editors.cancel"),
      confirm: t("editors.batch.confirmDelete")
    }
  },
  formatWidth: (width) => t("editors.pixels", { width }),
  formatFrameLabel: (page, width) => t("editors.frame", { page, width }),
  formatMarkTarget: (n, label) => t("editors.mark.target", { n, label }),
  formatMarkText: (n) => t("editors.mark.text", { n }),
  formatMarkEditLabel: (n) => t("editors.mark.editLabel", { n }),
  formatMarkDeleteLabel: (n) => t("editors.mark.deleteLabel", { n }),
  formatClearBoth: (count) => t("editors.batch.clearBoth", { count }),
  formatClearMarks: (count) => t("editors.batch.clearMarks", { count }),
  onEmit: {
    ChangedMark: ({ mark }) => Message.ChangedMark({ mark }),
    ChangedEdit: ({ edit }) => Message.ChangedEdit({ edit }),
    ChangedNote: ({ note }) => Message.ChangedNote({ note }),
    RequestedFocusDetail: () => Message.RequestedFocusDetail(),
    RequestedAdvance: ({ frameId }) =>
      Message.RequestedAdvance({ frameId }),
    RequestedSaveNote: ({ frameId, note }) =>
      Message.RequestedSaveNote({ frameId, note }),
    RequestedSaveMark: ({ frameId, note, rect, pen }) =>
      Message.RequestedSaveMark({ frameId, note, rect, pen }),
    RequestedUpdateMark: ({ reviewId, frameId, markerId, change }) =>
      Message.RequestedUpdateMark({
        reviewId,
        frameId,
        markerId,
        change
      }),
    RequestedDeleteMark: ({ reviewId, frameId, markerId }) =>
      Message.RequestedDeleteMark({ reviewId, frameId, markerId }),
    RequestedAccept: ({ frameId }) =>
      Message.RequestedAccept({ frameId })
  }
})
```

The parent supplies every localized text and executes every request; it
compiles from `review`, the active language and the controlled draft state.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost`, `TestHtmlHost` and `TestGlobalEvents`
on the real view inside a parent harness with controlled drafts. They cover
the heading, verdict, picture, comment, icons and loading and error
settlement; the saved comment outside waiting; direct accept success, failure
and retry; the confirmation questions for comments and marks, cancellation
with focus, failure staying open and retry, and advancement after the close
transition; mark creation, drawing with focus, pen and note edits, save and
cancel; note save, cancel, focus and dismissed whitespace-only edits; mark
list delete, edit, update and cancel; locked deletion and pending lock; the
document key guards and Escape cancellation; and label and key changes. Run
the focused test from this package with `mise exec -- bun run test`.
