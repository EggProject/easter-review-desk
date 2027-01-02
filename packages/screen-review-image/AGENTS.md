# @easter-review-desk/screen-review-image

The shared image review screen of the web application and the Chrome
extension in Effect UI. It composes the real `ReviewFrame` and
`ReviewSidePanel` with the shared image toolbar, image warnings, image views,
picture mark form and picture mark list. The screen owns the image viewer
state: the selected pixel width and view, the zoom, mark visibility, drawing,
the open draft, the locally saved marks and the save, edit and delete
requests. It carries no translation, no configuration and no runtime, imports
no React and starts no navigation. Its own mounts touch only its viewer: they
restore focus to the visible draw toggle and keep the draft view still in the
scroll viewport.

## Files

- `src/review-image.ts` is the public entry. It holds the label, config,
  event and option schemas and types, the translator type and guard, the
  internal `ReviewImageViewer` component with the viewer model, messages,
  commands, key subscription and mounts, and the `ReviewImageScreen` view
  function.
- `src/review-image.css` holds the scoped styles of the viewer root and the
  sticky draft card.
- `test/review-image.test.ts` mounts the real screen and its composed
  controls in a parent harness with `HtmlPlay`, `HtmlLocator`, `Locator`,
  `TestHost`, `TestHtmlHost` and `TestMediaQueries`, and checks the rendered
  DOM, the typed events, the reported draft state, the requests and the
  failure events.
- `AGENTS.md` describes the package.

## Public entry

`@easter-review-desk/screen-review-image/review-image` exports:

- `ReviewImageScreen(h, options)`, an `h`-first generic view function
  `<Msg, R = never>` like `ReviewFrame`. It mounts the frame around the side
  panel and the keyed viewer. A change of review id starts a new viewer.
- `ReviewImageScreenOptions<Msg, R>`:
  - `review`: the displayed `ImageReview` (`BeforeAfter`, `SpecVsResult`,
    `ReferenceVsOurs` or `Single`).
  - `frame`: the prepared `ReviewFrameOptions` without `children`, `panel`,
    `review` and `onEmit`.
  - `sidePanel`: the prepared `ReviewSidePanelOptions` without `review`,
    `decisionSlot` and `onEmit`.
  - `labels` (`ReviewImageLabels`): every static localized text of the
    toolbar, views, image views, warnings, draft form and mark list.
  - `config` (`ReviewImageConfig`): the initial `layout` and `zoom`, the
    offered `zooms`, the initial `opacityPct` of the fade view, the
    `comparison` settings, the `cancelKey` of the note editors, the
    `mobileQuery` that selects the mobile toolbar and the optional tooltip
    `popup`.
  - `translate`: the caller's `ReviewImageTranslate` function. It builds the
    derived and interpolated texts of the active language: the
    `ReviewImageTranslationKey` values `editors.pixels`,
    `editors.image.widthHint`, `editors.fit`, `editors.image.fitHint`,
    `editors.image.originalHint`, `editors.image.doubleHint`,
    `editors.image.zoomHint`, `editors.image.compare`,
    `editors.image.draft`, `editors.image.measured`, `editors.mark.target`,
    `editors.mark.text`, `editors.mark.editLabel` and
    `editors.mark.deleteLabel`. The measured line has its `<part>` markers
    stripped before it reaches the warning view.
  - `onEmit`: an optional callback or per-tag handler map for the screen
    events. A handler returns the caller's message or `undefined` to ignore
    the event.
- `ReviewImageScreenEvents`: the union of `ReviewFrameEvents`,
  `ReviewSidePanelEvents` and `ReviewImageEvents`, so every frame navigation
  event, side-panel selection, decision, note and comment event, mark failure
  and reported draft state reaches the parent.
- `ReviewImageEvents`: `FailedImageMark({ operation, error })`, where
  `operation` is `imageMarkFailed`, `markFailed` or `deleteFailed`, and
  `ReportedDraft({ active })`. The parent reports the failure with its
  feedback service and guards navigation and decisions from the reported
  active draft state.
- `ReviewImageLabels`, `ReviewImageFormLabels`, `ReviewImageConfig`,
  `ReviewImageTranslationKey`, `ReviewImageTranslateValues`,
  `ReviewImageTranslate`, `isReviewImageTranslate`, `ReviewImageScreenEmit`
  and `ReviewImageScreenEvents`: their schemas, types and guard.

`isReviewImageTranslate(value)` accepts any function and rejects null,
undefined, primitives, objects and arrays.

## Behaviour

The viewer sorts the sides by id and starts at the width chosen by
`startWidth(review)`, at the configured layout, except that a single-picture
review in a pair-only view starts in `side`, as the original viewer does. It
starts with the marks visible and the fade amount from `opacityPct`. A media
query subscription reports whether the viewport is narrow, so the shared
toolbar selects its mobile form for paired reviews.

The shared `ImageToolbar` shows the available pixel widths, the paired views,
the zoom choices, mark visibility and drawing. Changing the width clears the
selected mark. Changing the view cancels drawing and drops the open draft.
Visibility changes need a view that shows marks, and drawing needs a markable
review in such a view. While drawing, a document keydown subscription cancels
drawing on Escape, ignoring composition, repeats, Control or Meta shortcuts,
editable targets, prevented events and open modals; Alt passes only with a
non-letter, non-digit key, matching the screen key rule of the original.
When drawing ends through Escape, the form's Cancel button or a successful
save, the visible `[data-image-draw-toggle]` inside this viewer gains focus
with `preventScroll: true`. A failed save, an ignored stale save, another
draft or another screen does not move focus.

Drawing on a picture fills the draft from `draftAfterDrag` with the current
draft colour or the default mark colour and the current shape or `rect`. Only
the `waiting-user` status of the review is markable. The draft card stays
sticky above the pictures and holds the shared `PictureMarkForm` with the note
field, colour and shape pickers, save and cancel buttons and the configured
cancel key. The form focuses the note field when the draft opens. While a
save is pending the form is disabled and the draft fields ignore changes. The
values of the draft and the width form the `SaveMarkRequest` sent by the
shared `saveImageMark` client through an Effect `Command`.

The viewer emits `ReportedDraft({ active })` only when the logically active
draft `canDraw && drawing && draft !== null` changes. Drawing a rectangle on
a markable review makes it active; clearing the draft, Escape, form Cancel,
changing the view, turning drawing off, closing a successful save or a review
status or props change that disables drawing reports it inactive. Turning
drawing mode on without a rectangle, editing the note, colour or shape,
pending saves, a failed save of the current draft and stale save answers emit
nothing, and a failed current save keeps the draft active. The viewer never
reports an event for a new rectangle that replaces a draft that is already
active.

The draft card mount keeps the view still like the original
`keepViewStill`: it finds the nearest scrollable viewport above the card,
applies `formScrollShift` from the shared image-view rules and
`frameUncoverShift` for the `[data-mark-draft]` frame, observes the card and
the `[data-testid="image-views"]` container with a `ResizeObserver`, and
disconnects the observer and restores the scroll shift when the card closes.
All lookups stay inside this viewer. The viewer root mount watches the focus
request count and focuses the draw toggle only when it grows.

A saved mark is acknowledged against the refresh version captured when the
save started: a server refresh that already carries the mark wins over a late
save answer, and otherwise the mark joins the retained local marks until a
refresh includes it. A save success with the current draft version closes the
draft and stops drawing; a failure of the current or a stale save ends the
saving state and emits `FailedImageMark` with `imageMarkFailed`. The shared
`ImageWarnings` shows width-mismatch warnings for the shown sides and uses the
supplied measured-width formatter. The shared `ImageViews` renders the side,
stack, slider, fade and difference views and the marks, and reports selected
marks and finished drags.

The shared `PictureMarkList` receives the rows ordered by mark number, the
side labels, the per-row note, edit and delete labels, the selected mark, the
review id only for a `waiting-user` review and the configured cancel key. A
delete request calls `deleteReviewMark` through an Effect `Command`; on
success the mark leaves both the displayed and retained marks, and on failure
the list stays unchanged and `FailedImageMark` carries `deleteFailed`. An
edit request calls `editReviewMark` through an Effect `Command`; failure emits
`FailedImageMark` with `markFailed`, and the refreshed server data updates
the list. The viewer emits no navigation events itself.

`ReviewImageScreen` forwards the frame's `RequestedOpenReview` and
`RequestedBack` events and all five side-panel events to the caller's
`onEmit`, alongside the viewer's `FailedImageMark` and `ReportedDraft`,
without changing payloads; both the callback and the per-tag handler map
receive them.
The review id keys the viewer, and the toolbar, draft card, views and list
carry distinct child keys; the repeated sides, warnings and named overlays
carry keys for their children.

## Styles

`@easter-review-desk/screen-review-image/review-image.css` holds the scoped
styles. The integrator loads it after the active theme and after the
stylesheets of the shared controls the screen composes; TypeScript sources
never import CSS. Selectors are limited to this package's
`.review-desk-review-image-*` classes, use the active theme variables, add no
literal colours and use no global selectors. The root is a column flex stack
with the original flex gap, top and side padding and shrinking behaviour; the
draft card is sticky to the top above the pictures.

## Usage

```ts
import { ReviewImageScreen } from "@easter-review-desk/screen-review-image/review-image"
import type {
  ReviewImageConfig,
  ReviewImageLabels,
  ReviewImageTranslate
} from "@easter-review-desk/screen-review-image/review-image"

const labels: ReviewImageLabels = {
  toolbar: {
    width: t("editors.image.width"),
    view: t("editors.image.view"),
    size: t("editors.image.size"),
    markTitle: t("editors.mark.title"),
    drawToggle: t("editors.mark.draw"),
    toggleHint: t("editors.image.toggleHint"),
    drawHint: t("editors.image.drawHint"),
    marksHint: t("editors.image.marksHint"),
    settings: t("editors.image.settings"),
    settingsHint: t("editors.image.settingsHint"),
    close: t("ui.close"),
    done: t("editors.image.done"),
    draw: t("editors.image.draw"),
    cancel: t("editors.cancel"),
    mobileHint: t("editors.image.mobileHint")
  },
  views: {
    side: { label: t("editors.side"), hint: t("editors.image.sideHint") },
    stack: { label: t("editors.image.stack"), hint: t("editors.image.stackHint") },
    slider: { label: t("editors.image.slider"), hint: t("editors.image.sliderHint") },
    fade: { label: t("editors.image.fade"), hint: t("editors.image.fadeHint") },
    difference: {
      label: t("editors.image.difference"),
      hint: t("editors.image.differenceHint")
    }
  },
  imageViews: {
    missing: t("editors.image.missing"),
    compare: "",
    fadeAmount: t("editors.image.fadeAmount"),
    explainDifference: t("editors.image.explainDifference"),
    heightMismatch: t("editors.image.heightMismatch")
  },
  warnings: {
    widthMismatch: t("editors.image.widthMismatch")
  },
  form: {
    note: t("editors.mark.note"),
    save: t("editors.save"),
    cancel: t("editors.cancel"),
    color: t("editors.mark.color"),
    shape: t("editors.mark.shape"),
    colorNames,
    shapeNames
  },
  list: {
    title: t("editors.mark.title"),
    empty: t("review.imageEmpty"),
    agent: t("author.agent"),
    user: t("author.user"),
    edit: t("editors.mark.edit"),
    delete: t("editors.mark.delete"),
    color: t("editors.mark.color"),
    shape: t("editors.mark.shape"),
    colorNames,
    shapeNames,
    save: t("editors.save"),
    cancel: t("editors.cancel")
  }
}

const config: ReviewImageConfig = {
  layout: imageConfig.layout,
  zoom: imageConfig.zoom,
  zooms: imageConfig.zooms,
  opacityPct: imageConfig.opacityPct,
  comparison,
  cancelKey: config.keys.cancel,
  mobileQuery: "(max-width: 48rem)",
  popup: config.popup
}

const translate: ReviewImageTranslate = (key, values) =>
  t(key, values)

ReviewImageScreen(h, {
  review,
  frame: {
    reviews,
    wide,
    layout: frameLayout,
    labels: frameLabels,
    formatPosition,
    formatWaiting,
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
    formatComments,
    formatRounds
  },
  labels,
  config,
  translate,
  onEmit: {
    RequestedOpenReview: ({ reviewId }) => Message.OpenReview({ reviewId }),
    RequestedBack: () => Message.Back(),
    SelectedTab: ({ tab }) => Message.SelectTab({ tab }),
    RequestedDecision: ({ outcome, note, optionId }) =>
      Message.Decide({ outcome, note, optionId }),
    ChangedNote: ({ note }) => Message.ChangeNote({ note }),
    ChangedComment: ({ text }) => Message.ChangeComment({ text }),
    RequestedComment: ({ text }) => Message.SendComment({ text }),
    FailedImageMark: ({ operation, error }) =>
      Message.ReportMarkError({ operation, error }),
    ReportedDraft: ({ active }) => Message.ReportDraft({ active })
  }
})
```

Every value in `ReviewImageLabels` is a ready translated string, such as the
form note label `editors.mark.note`. The draft title, per-mark note field
labels, mark names, row action labels, compare name and measured-width lines
are formed on each render by the supplied `translate` function, so a language
change updates them while the screen stays mounted.

The integrator loads the stylesheet of this package and of every shared
control it composes from the application entry, never from TypeScript. The
screen imports only `effect`, the listed public workspace entries and the
parent's `h`; it adds no external dependency.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `it.effect`
and real `Html.component` harnesses over `HtmlPlay.make` and the
`TestHost.layer` and `TestHtmlHost.layer` pair, because `HtmlScene` does not
render component children. They check the translation guard truth table,
initial rendering and custom labels, frame and side panel composition, width,
view, warnings, missing pictures, mark visibility and selection, view-change
drawing cancellation, zoom choices, the complete draft drag, colour, shape,
focus, disabled save, request body and saved mark refresh merge, Escape
cancellation with its guards, save failure events and kept draft, edit,
delete and failure events, the reported draft state on drawing, cancelling,
Escape, failed and successful saves through both the callback and the per-tag
handler map, the single-review layout and read-only mark, the mobile media
query delegation, and frame and side-panel events through both the callback
and the per-tag handler map. `TestHost` records the viewer mounts without
running them; the real browser suite `review-images-events` exercises the
focus return and scroll alignment in Chrome. Network requests use a stubbed
`fetch` restored after every test. Run the focused test from this package
with `cd packages/screen-review-image && mise exec -- bun run test` once the
package manifest and workspace registration are in place.
