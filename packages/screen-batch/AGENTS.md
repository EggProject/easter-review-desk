# @easter-review-desk/screen-batch

The batch review screen of the web application and the Chrome extension. It
composes the shared `@easter-review-desk/ui-review-frame` and
`@easter-review-desk/ui-review-side-panel` with the batch parts
`@easter-review-desk/ui-batch-parts`, `@easter-review-desk/ui-batch-detail`,
`@easter-review-desk/ui-batch-result` and `@easter-review-desk/ui-decided-frames`.
It replaces the three-column React batch screen: the width toolbar, the list
of open frames, the frame editor and the decision summary in the side panel.
The package carries no translations, no network access, no Chrome dependency,
no React and no runtime. The caller supplies the displayed review, the
prepared frame and side panel options, every localized label and formatter,
the configuration and the typed event handler.

## Files

- `src/batch.ts` is the public entry: the label, configuration and event
  schemas, the private shell and layout components with the batch state, the
  formatter precomputation, the keyboard subscriptions and the `BatchScreen`
  view function.
- `src/batch.css` holds the scoped layout rules.
- `test/batch.test.ts` mounts the real screen in a parent harness and checks
  the rendered composition, width filtering, selection and focus, keyboard
  handling, draft locking, save, accept, mark, decision and full-screen
  behaviour, configuration updates and the typed events.

## Public entry

`@easter-review-desk/screen-batch/batch` exports:

- `BatchScreenLabels`: `{ toolbar, grid, detail, result }`, the shared
  `BatchToolbarLabels`, `FrameGridLabels`, `BatchDetailLabels` and
  `BatchResultLabels` of the composed controls.
- `BatchScreenConfig`: `{ initialWidth, acceptKey, editKey, cancelKey }`.
  `initialWidth` is a `BatchWidth` (`"all"` or a pixel width); a numeric width
  that no frame offers starts as `"all"`.
- `BatchScreenEvents`, a tagged enum of:
  - `RequestedOpenReview({ reviewId })` and `RequestedBack()` from the frame.
  - `SelectedTab({ tab })`, `RequestedDecision({ outcome, note, optionId? })`,
    `ChangedNote({ note })` (the decision note), `ChangedComment({ text })`
    and `RequestedComment({ text })` from the side panel.
  - `RequestedSaveNote({ frameId, note })`,
    `RequestedSaveMark({ frameId, note, rect, pen })`,
    `RequestedUpdateMark({ reviewId, frameId, markerId, change })`,
    `RequestedDeleteMark({ reviewId, frameId, markerId })` and
    `RequestedAccept({ frameId })` from the frame detail.
  - `RequestedAcceptRemaining()` and `RequestedFinish()` from the decision
    summary.
- `createBatchScreen(activeElement)` returns `BatchScreen(h, options)` with
  `BatchScreenOptions<Msg>`. Create it once per host with a function that
  returns the active element of the host document. This is an `h`-first view
  function generic in the parent message and an optional requirement
  parameter. The options are:
  - `review`: the displayed `BatchReview`.
  - `frame`: the caller's prepared `ReviewFrameOptions<never>` without
    `children`, `panel`, `review` and `onEmit`. It includes `reviews`, `wide`,
    `layout`, the frame labels, `formatPosition`, `formatWaiting`, optional
    `focusReady`, `ownScroll`, `popup` and `lowerPanel`. The screen passes
    `ownScroll` through; the batch layout expects it to be `true`, as in the
    original screen.
  - `sidePanel`: the caller's prepared `ReviewSidePanelOptions<never>` without
    `review`, `decisionSlot` and `onEmit`: its labels, `initialTab`, decision
    state, comments, comment text, rounds, facts, popup and the
    `formatComments` and `formatRounds` formatters.
  - `labels`: `BatchScreenLabels`.
  - `config`: `BatchScreenConfig`.
  - `progressLabel`: the already localized progress text shared by the
    toolbar and the decision summary.
  - `formatWidth(width)`, `formatFrameLabel(page, width)`,
    `formatSelectLabel(page, width)`, `formatMarkTarget(n, label)`,
    `formatMarkText(n)`, `formatMarkEditLabel(n)`,
    `formatMarkDeleteLabel(n)`, `formatClearBoth(count)`,
    `formatClearMarks(count)`, `formatRemaining(open)`,
    `formatReviewed(count)`, `formatZoomLabel(label)` and
    `formatReturnLabel(page, width)`.
  - Optional `busy`: a request is in flight. It disables the width filter,
    frame selection, detail fields and decisions, blocks the accept and edit
    keys in the capture phase, and is passed to the detail and decision
    summary as their pending flag.
  - Optional `blocked`: the caller's leave guard is not free. It locks the two
    decision summary actions as the original guard did. An internal draft or a
    pending request locks them as well.
  - Optional `onEmit`, either a callback or one handler per event tag. The
    screen reports every external operation and edit through it.

## Behaviour

The screen renders `ReviewFrame` around the batch layout and `ReviewSidePanel`
as the panel. While the review waits for the user, the decision slot holds
`BatchResult` with the batch progress, the approve-remaining and finish
buttons, the remaining sentence and the `DecidedFrames` list. For any other
status the slot is omitted, so the panel shows its shared `ReviewDecision`.
The panel receives the caller's side panel options and forwards its events
through `BatchScreenEvents`.

The layout is built inside a component that reads the frame's full-screen
state with `useMaximized`. In full screen the toolbar and the frame list are
hidden; the detail region fills the remaining space and receives focus when
the viewer enters full screen. The detail region carries `data-batch-detail`,
is programmatically focusable, and holds the `BatchDetail` of the selected
frame inside a fieldset disabled while a bulk request is pending. The detail
is keyed by the review and frame ids so its local question and accept state
resets with the frame; the grid cards, decided frame rows and zoom dialogs
carry keys from their frame ids.

The screen keeps the width filter, the selected frame id, the mark, edit and
note drafts, the pending request marker and the detail focus token in its own
schema-backed model. The initial width comes from `config.initialWidth`, or
`"all"` when no frame offers it. The selected frame is the open frame that
matches the width filter, or the first frame when every frame has a verdict;
the selection is pinned by id so it does not move when its frame receives a
verdict. A draft or an in-flight request pins its frame and locks the width
and selection. Selecting a frame from the grid, returning to a decided frame,
cancelling a draft, saving a mark or edit, accepting a frame and maximizing
all focus the detail region through a focus command that runs in the layout
instance. Returning to a decided frame switches the filter to `"all"` when
that frame is not visible in the current width. The arrow keys (`ArrowLeft`
and `ArrowRight`) walk the open frames through a document keydown
subscription and follow the same guards as the original screen keys: they
leave arrow keys to buttons, tab lists and radio groups, ignore prevented,
modal, editable, repeated, Meta and Control events, allow
Alt only with a single symbol key, and cancel the default only when they act.
While `busy`, a capture-phase listener cancels the configured accept and edit
keys outside editable fields.

The draft and request rules follow `ui-batch-detail`. Typing a comment creates
a note draft, starting a mark creates a mark draft, editing a mark creates an
edit draft, and cancelling clears the draft and focuses the detail. Requesting
a save, update or delete emits the matching event and records the pending
request and its target. A pending request locks the width, the selection,
the detail fields and the two decision summary actions. The parent receives
`ReportedDraft` when the screen acquires or releases this lock, including
the lifetime of an unsaved draft. Use it to guard navigation and decisions.

Removing a frame drops its pending request and drafts. Removing a mark
stops editing it even if a failed update is still pending. A draft can
only be shown on its own frame.
Only the requested change on the target frame confirms a save. A new mark
must also have a new id. An unrelated refresh leaves the draft and request
in place. If `busy` ends without the saved result, the user can retry with
the same draft. An accepted frame advances the selection even when the
caller clears `busy` in a later update. The caller supplies updated frames,
markers and decisions in the controlled review. The screen itself sends no request and shows no
notification.

When the review id changes, the screen resets the width, selection, drafts and
pending marker while keeping the focus counter, so a changed review starts
clean without stealing the title focus of the frame. A change of status,
labels, side panel data, frame options or key configuration updates the view
without resetting the width, selection or drafts.

## Styles

`@easter-review-desk/screen-batch/batch.css` holds the scoped styles. The
integrator loads it after the active theme and after the stylesheets of
`@easter-review-desk/ui-review-frame`,
`@easter-review-desk/ui-review-side-panel`,
`@easter-review-desk/ui-batch-parts`,
`@easter-review-desk/ui-batch-detail`,
`@easter-review-desk/ui-batch-result`,
`@easter-review-desk/ui-decided-frames` and
`@easter-review-desk/ui-scroll-area`; TypeScript sources never import CSS.
Selectors stay within this package's `.review-desk-batch*` classes. The rules
reproduce the original outer padding and gaps, the wide two-column grid, the
narrow column order, the full-screen fill, the detail content padding and
outline reset, and the `display: contents` fieldset. No literal colour and no
global selector is added.

## Usage

```ts
const BatchScreen = createBatchScreen(() => root.ownerDocument.activeElement)
BatchScreen(h, {
  review,
  frame: {
    reviews: state.reviews,
    wide,
    layout: {
      viewerPct: config.review.viewerPct,
      viewerMinPct: config.review.viewerMinPct,
      sideMinPx: config.review.sideMinPx,
      upperPct: config.nested.firstPct,
      upperMinPct: config.nested.minPct
    },
    labels: frameLabels,
    formatPosition: (position, total) =>
      t("review.position", { index: position, total }),
    formatWaiting: (count) => waitingText(count),
    ownScroll: true,
    focusReady: !splashVisible,
    popup: config.popup
  },
  sidePanel: {
    labels: sidePanelLabels,
    initialTab: config.reviewTab,
    comments: model.comments,
    commentText: model.commentText,
    rounds: model.rounds,
    facts: model.facts,
    formatComments: (total) => formatTab("review.comments", total),
    formatRounds: (total) => formatTab("review.rounds", total)
  },
  labels: {
    toolbar: batchLabels.toolbar,
    grid: batchLabels.grid,
    detail: {
      ok: t("editors.batch.ok"),
      change: t("editors.batch.change"),
      needsChange: t("editors.batch.needsChange"),
      markNote: t("editors.mark.note"),
      drawHint: t("editors.batch.draw"),
      comment: batchLabels.comment,
      markList: markLabels,
      question: {
        clearComment: t("editors.batch.clearComment"),
        clearHint: t("editors.batch.clearHint"),
        cancel: t("editors.cancel"),
        confirm: t("editors.batch.confirmDelete")
      }
    },
    result: {
      restOk: t("editors.batch.restOk"),
      finish: t("editors.batch.finish"),
      decided: batchLabels.decided
    }
  },
  config: {
    initialWidth: config.batchWidth,
    acceptKey: config.keys.accept,
    editKey: config.keys.edit,
    cancelKey: config.keys.cancel
  },
  progressLabel: batchProgressLabel(review, t),
  formatWidth: (width) => t("editors.pixels", { width }),
  formatFrameLabel: (page, width) => t("editors.frame", { page, width }),
  formatSelectLabel: (page, width) =>
    t("editors.batch.selectLabel", { page, width }),
  formatMarkTarget: (n, label) => t("editors.mark.target", { n, label }),
  formatMarkText: (n) => t("editors.mark.text", { n }),
  formatMarkEditLabel: (n) => t("editors.mark.editLabel", { n }),
  formatMarkDeleteLabel: (n) => t("editors.mark.deleteLabel", { n }),
  formatClearBoth: (count) => t("editors.batch.clearBoth", { count }),
  formatClearMarks: (count) => t("editors.batch.clearMarks", { count }),
  formatRemaining: (open) => t("editors.batch.remaining", { count: open }),
  formatReviewed: (count) => t("editors.batch.reviewed", { count }),
  formatZoomLabel: (label) => t("editors.zoom", { label }),
  formatReturnLabel: (page, width) =>
    t("editors.batch.returnLabel", { page, width }),
  busy: model.busy,
  blocked: guardState !== "free",
  onEmit: {
    RequestedSaveNote: ({ frameId, note }) =>
      Message.SaveNoteRequested({ frameId, note }),
    RequestedSaveMark: (event) => Message.SaveMarkRequested(event),
    RequestedUpdateMark: (event) => Message.UpdateMarkRequested(event),
    RequestedDeleteMark: (event) => Message.DeleteMarkRequested(event),
    RequestedAccept: ({ frameId }) =>
      Message.AcceptFrameRequested({ frameId }),
    RequestedAcceptRemaining: () => Message.AcceptRemainingRequested(),
    RequestedFinish: () => Message.FinishRequested()
  }
})
```

The parent applies every returned review update, stores the side panel tab
and comment text, performs the writes, shows the notifications, passes the
leave guard state as `blocked` and clears `busy` when the request ends.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`
and `TestHost` on the real screen inside a parent harness. They cover the
composed layout, labels, progress and decision slot, width filtering with
initial and missing widths, keyboard selection and guards, draft locks and
Escape cancellation, note save, mark draft cancel, decided-frame return with
mark delete and update forwarding, direct accept and advance, approve-remaining
and finish with busy, blocked and finished states, label and key
configuration, review change reset and full-screen behavior. Run the focused
test from this package with `mise exec -- bun run test`.
