# @easter-review-desk/ui-image-views

The shared image views of the web application and the Chrome extension. It
replaces the React image views with an `h`-first composition of the shared
`@easter-review-desk/ui-scroll-area`, `@easter-review-desk/ui-empty`,
`@easter-review-desk/ui-picture-mark-overlay`,
`@easter-review-desk/ui-compare-slider` and `@easter-review-desk/ui-slider`
packages over the shared image-view rules of `@easter-review-desk/review-state`.
The package holds no translation, configuration, network access, browser
dependency or runtime of its own.

## Files

- `src/image-views.ts` is the public entry. It holds the label, mark, draft,
  comparison and props schemas, the component events and model, the pure
  sizing and comparison geometry rules, the side-by-side, drag-comparison,
  comparison and missing-picture views, and the `ImageViews` component.
- `src/image-views.css` holds the scoped layout and image styles.
- `test/image-views.test.ts` mounts the real component in a parent harness and
  checks every view, the picture sizing and scaling, the missing pictures, the
  marks, the comparison controls and the typed events.

## Public entry

`@easter-review-desk/ui-image-views/image-views` exports:

- `ImageViews`, a schema-backed `Html.component`. Call it with `h`, `props`
  and `onEmit` and map its events to the parent's messages. Its model holds
  only the fade amount, initialised from `props.opacityPct`; every other
  value is the caller's. Switching between fade and difference
  keeps the amount while both shots are available. Returning from another
  view or a missing shot starts the comparison at the configured amount.
- `ImageViewsProps`:
  - `sides`: the domain `Side` values to show, in display order.
  - `width`: the selected pixel width. Each picture is read with the shared
    `shotAt(side, width)` rule.
  - `view` (`ImageView` from the shared review state): `side`, `stack`,
    `slider`, `fade` or `difference`.
  - `size` (`ImageSize` from the shared review state): `"fit"` or a pixel
    percentage of the original width.
  - `marks` (`ImageViewsMarks`): the shared mark state for the pictures:
    `visible`, `drawing`, `canDraw`, optional `selectedId`, the nullable
    current `draft` (`ImageViewsMarkDraft`, with its side, note, colour and
    shape) and `bySide`, the domain `Marker` lists of sides `a` and `b`.
  - `labels` (`ImageViewsLabels`): the translated `missing` picture text, the
    `compare` accessible name of the drag comparison (already formed with
    the two side labels), the `fadeAmount` slider name, the
    `explainDifference` text and the `heightMismatch` text.
  - `markNames`: optional translated accessible names keyed by mark id, as
    accepted by `PictureMarkOverlay`; a mark without an entry uses its number.
  - `comparison` (`ImageViewsComparison`): the caller's drag-comparison
    settings `{ defaultValue, step, interaction, orientation }`, passed to
    the shared `CompareSlider`.
  - `opacityPct`: the caller's configured initial fade amount, from 0 to 100.
- `ImageViewsEvents`: typed `SelectedMark({ id })` when a mark is activated
  and `FinishedDrag({ sideId, rect })` when a drag finishes on a picture, with
  the normalized rectangle or `null` as `PictureMarkOverlay` reports it.
- `ImageViewsLabels`, `ImageViewsMarkDraft`, `ImageViewsMarks`,
  `ImageViewsComparison`, `ImageViewsProps` and `ImageViewsEvents`: their
  schemas and types. `ImageView` and `ImageSize` are re-exported from the
  shared review state.

The root is a `div` with class `review-desk-image-views`,
`data-testid="image-views"` and `data-view` naming the active view. Inside it
the shared `ScrollArea` renders both scrollbars and its viewport, content and
scrollbar slots, so only sideways scrolling stays with the views. The content
follows the original view selection:

- The `side` and `stack` views, and every single-picture review, render the
  `data-testid="image-side-by-side"` container with the side columns in order.
  Each column carries `data-side`, the fitted or shrunk class, the stacked
  class when stacked, and the original flex or width inline style: a fitted
  column uses `flex: 0 1 <shot width>px`, a numeric size uses the selected
  width scaled by the size, and a stacked fitted column has no width style.
  Each column shows its side label and, when a shot exists at the selected
  width, a keyed `data-testid="image-shot-frame"` with the picture width style
  (`width: 100%; max-width: <shot width>px` for fit, otherwise the scaled
  pixel width) holding the `draggable="false"` image (`data-testid="image-shot"`,
  `data-side`, `src`, `alt`, original `width` and `height`) and the shared
  `PictureMarkOverlay`. A side without a shot shows the shared `Empty` with
  the caller's `missing` title. The overlay receives the marks of its side
  when `marks.visible` is true, `selectable: true`, the selected id, the
  caller's mark names, the draft of its side, and `drawing` only while both
  `canDraw` and `drawing` are true.
- The `slider` view with both sides and both shots renders
  `data-testid="image-drag-comparison"` with the comparison stage dimensions
  (width, max width and aspect ratio from the larger measured width and
  height) and the shared `CompareSlider` configured by the caller's
  comparison settings. The accessible name is `labels.compare`; the before
  slot holds side `b`'s picture and the before label is side `a`'s label,
  the after slot holds side `a`'s picture and the after label is side `b`'s
  label, and every picture layer keeps its percentage width, `data-side="a"`
  or `data-side="b"`, `data-testid="image-layer"` and `draggable="false"`.
- The `fade` and `difference` views with both sides and both shots render
  `data-testid="image-comparison"` with the comparison stage. `fade` adds the
  labelled shared `Slider` between the side labels; the stage hides layer `a`
  at 100 percent and scales layer `b`'s opacity by the fade amount. `difference`
  shows the explanation and, when the shot heights differ, the height
  mismatch text, marks layer `b` with `mix-blend-mode: difference`, and draws
  the unmatched strip of the wider picture as the
  `data-testid="image-difference-strip"` element with `aria-hidden="true"`.
- Any other combination, including an empty side list or a paired view
  without a shot on one side, shows the shared `Empty` with the caller's
  `missing` title.

The component keeps the original data attributes and structure of the React
views; the shared controls own their own data slots and ARIA contracts. The
shared `CompareSlider` is wrapped in a box of the same comparison stage
dimensions that carries `data-testid="image-drag-comparison"`, because the
shared component accepts no root attributes. The shared `ScrollArea` likewise
sits inside the `image-views` root.

## Styles

`@easter-review-desk/ui-image-views/image-views.css` holds the styles. The
integrator loads it after the active theme and after the stylesheets of the
shared controls it composes; TypeScript never imports CSS. Selectors are
limited to this package's `.review-desk-image-views*` classes; they use the
active theme's variables and add no literal colours or global selectors. The
unmatched difference strip is the one visual constant: a solid strip that
must be white in both modes. It takes its opaque fill from the theme's
foreground token and passes it through `brightness(0) invert(1)`, which yields
pure white without a colour literal. The rules reproduce the original layout:
the 16 px side gap and column shrinking, the stacked column direction, the
block image with automatic height and full-width bounds, the comparison
column gap, the fade row and its flexible slider, the relative stages, the
absolute layers and the strip's positioning.

## Usage

```ts
ImageViews(h, {
  props: {
    sides,
    width: model.width,
    view: model.view,
    size: model.size,
    marks: {
      visible: model.marks.visible,
      drawing: model.marks.drawing,
      canDraw: model.marks.canDraw,
      selectedId: model.marks.selectedId,
      draft: model.marks.draft,
      bySide: model.marks.bySide
    },
    labels: {
      missing: t("editors.image.missing"),
      compare: t("editors.image.compare", {
        first: firstSide.label,
        second: secondSide.label
      }),
      fadeAmount: t("editors.image.fadeAmount"),
      explainDifference: t("editors.image.explainDifference"),
      heightMismatch: t("editors.image.heightMismatch")
    },
    markNames: marks.flatMap((marker) => {
      const side = sides.find((entry) => entry.id === marker.sideId)
      return side === undefined
        ? []
        : [{
            id: marker.id,
            name: t("editors.mark.target", { n: marker.n, label: side.label })
          }]
    }),
    comparison: config.comparison,
    opacityPct: reviewConfig.image.opacityPct
  },
  onEmit: {
    SelectedMark: ({ id }) => Message.SelectedMark({ id }),
    FinishedDrag: ({ sideId, rect }) => Message.FinishedDrag({ sideId, rect })
  }
})
```

The caller sorts and filters the sides as the screen requires and stores
every value that the toolbar changes. A fade amount changed by the user stays
in the component model; the caller passes `opacityPct` as the initial value
from its configuration.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator`, `TestHost` and `TestHtmlHost` on the
real component and a parent harness. They cover the side and stack layouts,
fit and numeric sizes, width changes, single pictures, missing and empty
pictures, mark names, selection events, visibility and drawing states, drafts,
finished drag rectangles, the drag comparison layers, keyboard and pointer
movement, the fade slider endpoints, difference blending, the explanation and
height mismatch texts and the unmatched strip. Run the focused test from this
package with `mise exec -- bun run test`.
