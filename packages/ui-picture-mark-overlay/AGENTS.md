# @easter-review-desk/ui-picture-mark-overlay

The shared picture mark overlay of the web application and the Chrome
extension. It places picture marks over the reviewed picture, shows the
current draft and drawing preview, captures the drawing pointer and reports
selected marks and finished drag rectangles to the caller. Every accessible
name, mark note and draft/pen value comes from the caller; the package holds
no translation, configuration or client-specific asset.

## Public entry

`@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay` exports:

- `MarkerRect`: the schema and type of a normalized picture rectangle
  `{ x, y, w, h }` using the domain `NormalizedCoordinate` bounds.
- `MarkPen`: the schema and type `{ color, shape }` of the next frame's colour
  and shape, using the domain `MarkColor` and `MarkShape`.
- `PictureMarkDraft`: the schema and type of a draft rectangle with optional
  `color` and `shape`.
- `PictureMarkName`: the schema and type `{ id, name }` of one mark's
  translated accessible name.
- `PictureMarkOverlayProps`, its schema and type:
  - `marks`: the domain `Marker` values to show, in order.
  - `names`: optional translated accessible names keyed by mark `id`. When a
    selectable mark has no entry, its number (`marker.n`) is its accessible
    name.
  - `draft`: optional draft rectangle with optional colour and shape; shown
    only while `drawing` is true.
  - `pen`: optional explicit colour and shape for the drawing preview. When
    omitted, the draft's colour and shape are used; when those are omitted
    too, `defaultMarkColor` from the shared review state and `rect` apply.
  - `drawing`: optional flag, false by default. True shows the draft, the
    drawing surface and the preview, and removes interactive marks from the
    pointer.
  - `selectedId`: optional id of the selected mark; its button gets
    `aria-current="true"` when selectable.
  - `selectable`: optional flag, false by default. True renders every mark as
    a labelled `button` with the shared tooltip; false renders the original
    `aria-hidden` decorative mark with `pointer-events: none`.
- `PictureMarkOverlayEvents`, its schema and type:
  - `SelectedMark({ id })` when a selectable mark is activated.
  - `FinishedDrag({ rect })` when a primary-button drag finishes, with the
    normalized `MarkerRect` or `null` when the drag is below the shared
    minimum size or the surface has no measured size.
- `PictureMarkOverlay`, the schema-backed Effect UI component. Call it with
  `h`, `props` and `onEmit` and map its events to the parent's messages.

Each mark keeps the original `data-color` and `data-shape` attributes and its
percentage inline style (`left`, `top`, `width`, `height`). The shared `Badge`
shows `marker.n` with variant `default` for an `agent` mark and `secondary`
for a `user` mark, plus the package badge class and `data-color`. Non-interactive
marks are `aria-hidden="true"`; selectable marks are `button type="button"`
with the caller's name as `aria-label`, `aria-current` when selected, and the
shared `Tooltip` trigger/popup/arrow showing `marker.note`. The draft keeps
`data-mark-draft` and is `aria-hidden`; the preview keeps `data-mark-preview`.
The drawing surface is `aria-hidden` and its preview uses the original
`left`/`top`/`right`/`bottom` percentages and pen colour/shape.

## Pointer handling

The drawing surface uses Effect UI pointer events and host measurement on the
measured surface rectangle. Only a left press (`button === 0`) starts a drag,
and only when no pointer is already active. The Effect UI `PointerPayload`
carries `button`, `pointerId` and viewport `x`/`y`; it has no `isPrimary`
field, so the component accepts the primary left press as `button === 0` and
tracks one active pointer id at a time. Moves, releases and cancellations of
another pointer id are ignored. A press measures the surface immediately and
stores the start point as a fraction of the picture. Later moves and the
release measure the current surface only for the endpoint, so a picture that
moves or resizes during a drag keeps its start anchored to the picture. A drag
whose start point cannot be measured finishes with `rect: null`. Drag
endpoints are clamped with `clampFraction` and the final rectangle comes from
`rectFromDrag`, so reversed and out-of-bounds drags clamp to the picture edges
and below-minimum drags finish with `rect: null`. `pointerdown` uses
`capturePointer: true`.
A release that arrives before the first measurement keeps its coordinates
until the measured start arrives. Each reply belongs to a drag and pointer.
Losing pointer capture after a release leaves the final measurement intact.
`pointercancel` cancels the active drag before release.
A mount stream on the surface listens for the DOM `lostpointercapture` event
and cancels only the active pointer; a capture loss for another pointer leaves
the drag untouched. Stopping `drawing` resets an active drag. The shared
`markerColor`, `defaultMarkColor`, `markerShape`, `clampFraction` and
`rectFromDrag` helpers from `@easter-review-desk/review-state` are used.

## Styles

`@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay.css` holds
the styles. The integrator loads it after the active theme and the badge and
tooltip sheets; TypeScript never imports CSS. Selectors are limited to the
package's `.review-desk-picture-mark-overlay*` classes and their own data and
ARIA attributes. The root and tooltip mark wrappers are `display: contents` so
marks keep the original direct child geometry; outlines use the active
theme's `--mark-*` variables through a custom property, selected and focus
rings use the same mark colour and `--ring`, the badge uses the mark colour
and its foreground token, and the surface keeps crosshair cursor and
`touch-action: none`. No literal colours or global selectors are added.

## Usage

```ts
PictureMarkOverlay(h, {
  props: {
    marks: pictureMarks,
    names: pictureMarks.map((marker) => ({
      id: marker.id,
      name: translate("editors.mark.target", { n: marker.n, label })
    })),
    draft: model.draft,
    pen: model.pen,
    drawing: model.drawing,
    selectedId: model.selectedId,
    selectable: true
  },
  onEmit: {
    SelectedMark: ({ id }) => Message.SelectedMark({ id }),
    FinishedDrag: ({ rect }) => Message.FinishedPictureDrag({ rect })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `TestHost` and `TestHtmlHost` on the real component
and a parent harness. They cover decorative and selectable marks, accessible
names, badges, tooltips, selection events, draft and pen fallbacks, drawing
surface visibility, primary left press, other buttons and pointer ids, a
moving and a resizing measured box during a drag, reversed and out-of-bounds
drags, final coordinates, below-minimum and zero-size null finishes, pointer
cancellation, pointer capture loss, and resetting an active drag when drawing
stops. Run the focused test from this package with `mise exec -- bun run test`.
