# @easter-review-desk/ui-decided-frames

The decided frames list of a batch review in Effect UI. It replaces the React
`DecidedFrames` and its `FrameThumbnail` over the shared
`@easter-review-desk/ui-button`, `@easter-review-desk/ui-empty`,
`@easter-review-desk/ui-item`, `@easter-review-desk/ui-pixel-width`,
`@easter-review-desk/ui-scroll-area`, `@easter-review-desk/ui-batch-parts`,
the kit `Dialog` of `effect/ui/kit` and the decided frame rule of
`@easter-review-desk/review-state/lib/batch-view`. The package has no copy of
its own, no network access, no Chrome dependency and no runtime. It carries no
translations and reports every return-to-frame selection to its parent as a
typed event; the zoom dialog state stays local.

## Files

- `src/decided-frames.ts` is the public entry: the label, event, entry and
  options schemas, the internal `DecidedFramesShell` component around the
  shared `Dialog` and `ScrollArea`, and the `DecidedFrames` view function that
  collects the decided frames and resolves every formatted text.
- `src/decided-frames.css` holds the scoped styles.
- `test/decided-frames.test.ts` mounts the real list and dialog in a parent
  harness and checks the DOM, the selection events and the zoom dialog.

## Public entry

`@easter-review-desk/ui-decided-frames/decided-frames` exports:

- `DecidedFramesLabels`: `{ returnToEditor, close, noneReviewed, verdict }`.
  `verdict` is `VerdictLabels` from `@easter-review-desk/ui-batch-parts/batch-parts`;
  the others are the localized return button text, dialog close text and
  empty state description.
- `DecidedFramesEvents`, a tagged enum of `SelectedFrame({ frame })` carrying
  the domain `Frame` chosen by the return button.
- `DecidedFramesOptions` and `DecidedFrames(h, options)`. The options are
  `review` (a `BatchReview` from review-state), the optional controlled
  `selectedId`, `selectionDisabled`, `labels`, the formatters
  `formatReviewed(count)`, `formatWidth(width)`, `formatFrameLabel(page, width)`,
  `formatZoomLabel(label)`, `formatReturnLabel(page, width)`, an optional `key`
  and the optional typed `onEmit`.
- `DecidedFrames` filters the review with `decidedFrames`, keeping the review
  order. The section is labelled by its `h2` heading showing
  `formatReviewed(count)`. Without decided frames it renders the shared
  `Empty` with the empty description and left alignment. Otherwise it renders
  the shared `ItemGroup` as a list labelled by the same heading, with one
  small `Item` per decided frame. An item whose frame id equals `selectedId`
  uses the muted variant and marks its return button with
  `aria-current="true"`; every other item uses the outline variant. Each item
  contains:
  - the item media with the zoom thumbnail: a button whose accessible name is
    `formatZoomLabel(frameLabel)` and whose picture has an empty alt text.
    Pressing it opens a local kit `Dialog`; the dialog title is the frame
    label and labels the popup, the picture carries the frame label as its alt
    text and the frame's pixel width as its maximum width, the shared
    `ScrollArea` wraps the header and picture, and the outline shared `Button`
    closes the dialog. A backdrop press or the close button closes the dialog;
    selecting a frame does not close it.
  - the item content with the title `frame.page · ` followed by the
    `PixelWidth` width text, the shared `Verdict` badge from
    `@easter-review-desk/ui-batch-parts/batch-parts`, and the note paragraph
    when the frame has a non-empty note.
  - the item actions with the outlined shared return button. It carries
    `formatReturnLabel(page, width)` as its accessible name and the localized
    return text. While `selectionDisabled` is set it stays focusable and
    disabled, and presses are ignored; the thumbnails still zoom. Pressing it
    emits `DecidedFramesEvents.SelectedFrame` with the full frame.
- The section exposes the `role="region"` name through its heading, and the
  selected row and return button update when the parent stores the selection.

## Behaviour

The selected frame id is controlled by the parent. The list owns only which
frame has its zoom dialog open: only one dialog opens at a time, a close
request clears it, and each dialog keeps its own trigger, title, picture and
close button. The list starts no request, holds no selected id and clears no
parent state. Every visible string comes from `labels` or the formatters; the
picture source and width and the frame label come from the frame.

## Styles

`@easter-review-desk/ui-decided-frames/decided-frames.css` holds the scoped
styles. The integrator loads it after the active theme, after the stylesheets
of the composed shared controls and after `batch-parts.css`; TypeScript
sources never import CSS. Selectors stay within this package's
`.review-desk-decided-frames-*` classes and the `data-slot` attributes of the
shared controls it composes, using the active theme variables. The rules
reproduce the section column gap and heading reset, the left-aligned empty
state, the top-aligned items and item content with its minimum width, the
wrapping note, the small return button size, the 5 rem thumbnail with its
focused ring and cropped image, the padded dialog header, the dialog overlay
and centered popup with its maximum width and height, the scroll area bounds,
the padded body grid, the title style and the full-width picture. No literal
colour and no global selector is added.

## Usage

```ts
DecidedFrames(h, {
  review,
  ...(model.selectedId === undefined ? {} : { selectedId: model.selectedId }),
  selectionDisabled: !model.free || model.busy,
  labels: {
    returnToEditor: t("editors.batch.return"),
    close: t("editors.close"),
    noneReviewed: t("editors.batch.noneReviewed"),
    verdict: {
      ok: t("editors.batch.ok"),
      needsChange: t("editors.batch.needsChange")
    }
  },
  formatReviewed: (count) => t("editors.batch.reviewed", { count }),
  formatWidth: (width) => t("editors.pixels", { width }),
  formatFrameLabel: (page, width) => t("editors.frame", { page, width }),
  formatZoomLabel: (label) => t("editors.zoom", { label }),
  formatReturnLabel: (page, width) =>
    t("editors.batch.returnLabel", { page, width }),
  onEmit: {
    SelectedFrame: ({ frame }) => Message.SelectedDecidedFrame({ frame })
  }
})
```

The parent switches the width to all when the selected decided frame is not in
the visible list, then stores the selected frame id.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real list inside a
parent harness. They cover the empty state and heading, the decided frame
order and fields, verdict badges and optional notes, selection and its muted
variant, return requests and parent-side selection, the disabled return
buttons, the thumbnail zoom dialog with its title, close button, picture and
backdrop close, reopening and switching dialogs, the typed event schema and
both localized labels. Run the focused test from this package with
`mise exec -- bun run test`.
