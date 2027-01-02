# @easter-review-desk/ui-batch-parts

The batch review parts in Effect UI: the review progress bar, the width
toolbar, the verdict badge and the frame grid. They replace the React
`BatchProgress`, `BatchToolbar`, `Verdict` and `FrameGrid` of the batch screen
over the shared `@easter-review-desk/ui-badge`,
`@easter-review-desk/ui-button`, `@easter-review-desk/ui-card`,
`@easter-review-desk/ui-empty`, `@easter-review-desk/ui-pixel-width`,
`@easter-review-desk/ui-progress`, `@easter-review-desk/ui-scroll-area` and
`@easter-review-desk/ui-toggle-group` packages. The package reads the batch
widths, progress and review types from
`@easter-review-desk/review-state/lib/batch-view`. It has no copy of its own,
no network access, no Chrome dependency and no runtime. It carries no
translations and reports every selection and width request to its parent as a
typed event.

## Files

- `src/batch-parts.ts` is the public entry: the width, label and event
  schemas, the `BatchProgress`, `Verdict`, `BatchToolbar` and `FrameGrid` view
  functions, and the internal shell components around the shared `Progress`,
  `ToggleGroup` and `ScrollArea` controls.
- `src/batch-parts.css` holds the scoped styles.
- `test/batch-parts.test.ts` mounts the real parts in parent harnesses and
  checks the DOM, the interactions and the typed events.

## Public entry

`@easter-review-desk/ui-batch-parts/batch-parts` exports:

- `BatchWidth`: `"all"` or a pixel width number.
- `VerdictLabels`: `{ ok, needsChange }`, the localized verdict badge texts.
- `BatchProgress(h, options)`, an `h`-first view function. The options are
  `review` (a `BatchReview` from review-state), `label` (view content typed
  with the parent message, so a plain localized text or content with its own
  messages works) and an optional `key` for a progress bar that shares its
  parent. It computes the reviewed share from `batchProgress` and draws the
  shared `Progress` with the label. The progress bar has the root
  `role="progressbar"`, its percentage value and the label as its accessible
  name.
- `BatchToolbarLabels`: `{ width, all }`, the group's accessible name and the
  all-widths item label.
- `BatchToolbarEvents`, a tagged enum of `RequestedWidth({ width })`, where
  `width` is a `BatchWidth`.
- `BatchToolbarOptions` and `BatchToolbar(h, options)`. The options are
  `review`, the controlled `width` (`"all"` or a number), `disabled`,
  `labels`, the already localized `progressLabel` text, the `formatWidth(width)`
  formatter such as `390 px`, an optional `key` and the optional typed
  `onEmit`. The toolbar draws the shared `ToggleGroup` with the accessible
  name `labels.width`, the all-widths item first and then every distinct image
  width of the batch in ascending order, followed by `BatchProgress`. Pressing
  an item emits `RequestedWidth` with `"all"` or the number; pressing the
  pressed item or pressing while disabled emits nothing. The caller stores the
  width.
- `Verdict(h, options)`, an `h`-first view function with `frame` and `labels`.
  A frame without a verdict renders nothing; an `ok` frame shows the secondary
  badge `labels.ok` and a change frame the secondary badge `labels.needsChange`.
- `FrameGridLabels`: `{ empty, active, select, verdict }`. `verdict` is
  `VerdictLabels`; the others are the localized empty state text, the active
  badge text and the select button text.
- `FrameGridEvents`, a tagged enum of `SelectedFrame({ frameId })`.
- `FrameGridOptions` and `FrameGrid(h, options)`. The options are `frames` in
  display order, the optional controlled `selectedId`, `wide`,
  `selectionDisabled`, `labels`, the `formatWidth(width)` formatter, the
  `formatFrameLabel(page, width)` formatter used as the image alt text, the
  `formatSelectLabel(page, width)` formatter used as the select button's
  accessible name, an optional `key` and the optional typed `onEmit`.
- `FrameGrid` renders the shared `Empty` with the empty title when there are
  no frames. Otherwise it wraps the shared `ScrollArea` in an element carrying
  the `data-batch-list` attribute, with the wide class filling its height and
  the narrow class letting the viewport overflow. Each frame is a small shared
  `Card` with a wrapping title of `frame.page`, a `PixelWidth` description, an
  active badge in the card action while selected, the picture with its frame
  label alt text, and a footer holding the `Verdict` badge and the shared
  `Button`. The select button uses the default variant while selected and the
  outline variant otherwise, has `aria-current="true"` while selected, carries
  the formatted select label as its accessible name, keeps `focusableWhenDisabled`
  and disables only every unselected frame while `selectionDisabled` is set.
  Pressing the card or the select button emits `SelectedFrame` with the frame
  id; a disabled select button emits nothing. The selected card receives the
  selected outline and the pointer cursor appears only while selection is
  enabled.

## Behaviour

The toolbar and grid are controlled: the width and selected frame id are
props, and the parent applies the emitted events. The progress value is
`((total - open) / total) * 100`, or zero when the total is zero. The toolbar
order is all widths, then the sorted distinct widths. The progress bar follows
the toggle group in the toolbar. The grid keeps the original DOM order inside
each card: header with title, description and optional action, content with
the picture, then footer with the verdict and select button. A card press and
a select button press each emit one selection event; a disabled unselected
select button ignores presses. `BatchProgress` accepts rich label content with
its own messages; the other parts receive every text through their labels and
formatters. No part starts a request or owns application state beyond the
controlled child controls.

## Styles

`@easter-review-desk/ui-batch-parts/batch-parts.css` holds the scoped styles.
The integrator loads it after the active theme and after the stylesheets of
the shared controls it composes; TypeScript sources never import CSS.
Selectors stay within this package's `.review-desk-batch-parts-*` classes and
the `data-slot` attributes of the shared controls it composes, using the
active theme variables. The rules reproduce the toolbar column gap, the wide
list height and end padding, the narrow overflow, the content column layout
with its gap and padding, the pointer cursor and selected outline of a card,
the wrapping frame title, the full-width picture and the wrapping footer gap.
No literal colour and no global selector is added.

## Usage

```ts
BatchProgress(h, {
  review,
  label: "2 / 4 reviewed, 1 change"
})

BatchToolbar(h, {
  review,
  width: model.batchWidth,
  disabled: !model.free,
  labels: { width: t("editors.batch.width"), all: t("editors.batch.all") },
  progressLabel: batchProgressText(review, t),
  formatWidth: (width) => t("editors.pixels", { width }),
  onEmit: {
    RequestedWidth: ({ width }) => Message.ChangedBatchWidth({ width })
  }
})

Verdict(h, { frame, labels: verdictLabels })

FrameGrid(h, {
  frames: batch.list,
  ...(batch.selected === undefined ? {} : { selectedId: batch.selected.id }),
  wide,
  selectionDisabled: !model.free,
  labels: {
    empty: t("editors.batch.empty"),
    active: t("editors.batch.active"),
    select: t("editors.batch.select"),
    verdict: verdictLabels
  },
  formatWidth: (width) => t("editors.pixels", { width }),
  formatFrameLabel: (page, width) => t("editors.frame", { page, width }),
  formatSelectLabel: (page, width) =>
    t("editors.batch.selectLabel", { page, width }),
  onEmit: {
    SelectedFrame: ({ frameId }) => Message.SelectedFrame({ frameId })
  }
})
```

The parent supplies the active language and stores every width or selection
request. The styled frame label and pixel width are already localized texts.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real parts inside
parent harnesses. They cover the progress value, label content and messages,
the verdict variants and omission, the toolbar order, accessible names,
pressed state, width requests, ignored empty and disabled toggles, label
updates, the empty frame grid, the frame cards, selection, disabled selection,
keyboard-accessible select buttons, wide and narrow list classes, label
updates and the typed event schemas. Run the focused test from this package
with `mise exec -- bun run test`.
