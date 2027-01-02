# @easter-review-desk/ui-image-toolbar

The shared image toolbar of the web application and the Chrome extension. It
shows the width, view and zoom choices and the mark controls of the image
viewer. A narrow paired screen uses the shared
`@easter-review-desk/ui-mobile-image-toolbar`; every other screen renders the
inline toolbar with the shared `@easter-review-desk/ui-toggle-group`,
`@easter-review-desk/ui-tooltip`, `@easter-review-desk/ui-field`,
`@easter-review-desk/ui-switch`, `@easter-review-desk/ui-toggle`,
`@easter-review-desk/ui-pixel-width` and `@easter-review-desk/ui-alert`
packages. The package carries no translation, no configuration, no browser
dependency and no runtime of its own.

## Files

- `src/image-toolbar.ts` is the public entry. It holds the width, zoom, view,
  mark, popup and label schemas, the component props and events, the mobile
  delegation and the inline toolbar view.
- `src/image-toolbar.css` holds the scoped styles.
- `test/image-toolbar.test.ts` mounts the real component in a parent harness
  and checks the inline toolbar, the tooltips, the mobile delegation, the
  typed events and the keyboard and disabled states.

## Public entry

`@easter-review-desk/ui-image-toolbar/image-toolbar` exports:

- `ImageToolbar`, a schema-backed `Html.component`. Call it with `h`, `props`
  and `onEmit` and map its events to the parent's messages. It keeps no model
  of its own; it forwards every requested change to its parent and the shared
  mobile toolbar. The caller stores each value and passes it back as a prop.
- `ImageToolbarProps`:
  - `widths`: ordered width choices `{ value, label, hint }`. `value` is the
    pixel width; `label` is the already translated pixel text, such as
    `390 px`; `hint` is the translated tooltip of the choice.
  - `width`: the current pixel width.
  - `paired`: whether the review has two sides. False hides the view group.
  - `mobile`: whether the viewport is narrow. The caller supplies the current
    mobile state; together with `paired: true` it delegates to
    `MobileImageToolbar` from `@easter-review-desk/ui-mobile-image-toolbar`.
  - `views` (`ImageToolbarViews`): for each of `side`, `stack`, `slider`,
    `fade` and `difference`, the translated `label` and tooltip `hint`.
  - `view` (`ImageView` from the shared review state): the current view.
  - `zooms`: ordered zoom choices `{ value, label, hint }`. `value` is
    `"fit"` or a pixel percentage; `label` is the translated text such as
    `Illesztés` or `100%`; `hint` is the tooltip of the zoom, such as the fit,
    original-size, double-size or numeric zoom hint.
  - `size` (`ImageSize` from the shared review state): the current zoom.
  - `draftOpen`: whether an editor draft is open. While true the width and
    view groups are disabled and report no change; the zoom group and the
    mark controls stay enabled.
  - `marks` (`ImageToolbarMarks`): `visible`, `drawing`, `canDraw` and
    `canToggleVisible`.
  - `labels` (`ImageToolbarLabels`): the width, view and size group names, the
    marks title, the drawing toggle label, the mark visibility, drawing and
    marks hint tooltips, and the mobile settings title, description, close and
    Done labels, mobile draw and cancel labels and mobile hint that are passed
    on to `MobileImageToolbar`.
  - `popup` (`ImageToolbarPopup`): optional tooltip offsets `sideOffset` and
    `alignOffset` from the caller's configuration, passed to every tooltip.
- `ImageToolbarEvents`: typed `ChangedWidth({ width })`,
  `ChangedView({ view })`, `ChangedSize({ size })`,
  `ChangedMarksVisible({ visible })` and `ChangedDrawing({ drawing })`. The
  component ignores a change equal to the current value, a width or view
  change while `draftOpen` is true, a visibility change while
  `canToggleVisible` is false and a drawing change while `canDraw` is false.
- `ImageToolbarWidthChoice`, `ImageToolbarZoomChoice`,
  `ImageToolbarViewOption`, `ImageToolbarViews`, `ImageToolbarMarks`,
  `ImageToolbarPopup` and `ImageToolbarLabels`: their schemas and types.

The inline root is the `data-testid="image-toolbar"` flex row with the width
group, the optional view group, the zoom group, the mark visibility field, the
drawing toggle and, in the views that do not show marks, the marks hint
alert. Each choice is a native toggle item wrapped in the shared tooltip, so
its accessible name is its text or translated label and its tooltip opens on
keyboard focus. The width choices render the translated pixel text through
`PixelWidth`. The mark visibility field has the horizontal shared `Field`, a
shared `Switch` with a generated `id`, a `FieldLabel` pointing at it and the
toggle hint tooltip. The drawing control is a shared outline `Toggle` with
`data-image-draw-toggle` and the draw tooltip. The slider, fade and difference
views show the shared alert with the marks hint; the side and stack views
show no alert. As in the original composed controls, the outer tooltip trigger
sets `data-slot="tooltip-trigger"` on the underlying toggle item, switch and
toggle while their own classes and ARIA states stay. On a narrow paired
screen the component renders `MobileImageToolbar` directly, mapping the choices
to `{ value, label }`, the view labels to the mobile view map and the labels
to `MobileImageToolbarLabels`; its mobile sheet keeps its own open state and
its events map to the same `ImageToolbarEvents`. The toolkit owns tooltip
hover, focus and dismissal and every control's keyboard behavior.

## Styles

`@easter-review-desk/ui-image-toolbar/image-toolbar.css` holds the styles. The
integrator loads it after the active theme and after the stylesheets of the
shared controls it composes. TypeScript never imports CSS. Selectors are
limited to this package's `.review-desk-image-toolbar-*` classes; they use the
active theme's variables and add no literal colours or global selectors. The
root keeps the original wrapping row with its 12 px gap, the choice groups
wrap, the tooltip wrapper spans use `display: contents` so the toggle items
and the switch stay direct flex items, and the mark field keeps its automatic
width.

## Usage

```ts
ImageToolbar(h, {
  props: {
    widths: widths.map((width) => ({
      value: width,
      label: t("editors.pixels", { width }),
      hint: t("editors.image.widthHint", { width })
    })),
    width: model.width,
    paired: review.sides.length > 1,
    mobile,
    views: {
      side: {
        label: t("editors.side"),
        hint: t("editors.image.sideHint")
      },
      stack: {
        label: t("editors.image.stack"),
        hint: t("editors.image.stackHint")
      },
      slider: {
        label: t("editors.image.slider"),
        hint: t("editors.image.sliderHint")
      },
      fade: {
        label: t("editors.image.fade"),
        hint: t("editors.image.fadeHint")
      },
      difference: {
        label: t("editors.image.difference"),
        hint: t("editors.image.differenceHint")
      }
    },
    view: model.view,
    zooms: config.image.zooms.map((zoom) => ({
      value: zoom,
      label: zoom === "fit" ? t("editors.fit") : String(zoom) + "%",
      hint: zoomHint(zoom)
    })),
    size: model.size,
    draftOpen: model.draftOpen,
    marks: {
      visible: model.marksVisible,
      drawing: model.marksDrawing,
      canDraw: model.marksCanDraw,
      canToggleVisible: model.marksCanToggleVisible
    },
    labels: {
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
    popup: config.popup
  },
  onEmit: {
    ChangedWidth: ({ width }) => Message.ChangedWidth({ width }),
    ChangedView: ({ view }) => Message.ChangedView({ view }),
    ChangedSize: ({ size }) => Message.ChangedSize({ size }),
    ChangedMarksVisible: ({ visible }) =>
      Message.ChangedMarksVisible({ visible }),
    ChangedDrawing: ({ drawing }) => Message.ChangedDrawing({ drawing })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator`, `Locator` and `TestHost` on the real component and a
parent harness. They cover the paired inline groups, tooltip triggers and
popups, keyboard tooltip opening and closing, the label and switch `for` and
`id` wiring, controlled updates and emitted events, the marks alert in views
without marks, a disabled paired view, the narrow paired mobile delegation
with its sheet and mapped labels and events, draft-disabled width and view
choices, disabled mark controls and caller-supplied labels, hints, choices and
popup offsets. Run the focused test from this package with
`mise exec -- bun run test`.
