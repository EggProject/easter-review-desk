# @easter-review-desk/ui-mobile-image-toolbar

The shared mobile image toolbar of the web application and the Chrome
extension. It collapses the width, view and zoom choices of the image viewer
into a bottom settings sheet, keeps the corner close and Done controls, and
shows the mark visibility and drawing buttons, or the mobile hint in views
that do not display marks. The package replaces the React mobile toolbar and
composes the shared `@easter-review-desk/ui-sheet`, `@easter-review-desk/ui-button`
and `@easter-review-desk/ui-toggle-group` packages. It carries no translation,
no configuration, no browser dependency and no runtime of its own.

## Files

- `src/mobile-image-toolbar.ts` is the public entry. It holds the choice,
  view, mark and label schemas, the component props and events, the internal
  sheet state and every Lucide icon drawn by the toolbar.
- `src/mobile-image-toolbar.css` holds the scoped styles.
- `test/mobile-image-toolbar.test.ts` mounts the real component in a parent
  harness and checks the rendered DOM, the typed events and the sheet.

## Public entry

`@easter-review-desk/ui-mobile-image-toolbar/mobile-image-toolbar` exports:

- `MobileImageToolbar`, a schema-backed `Html.component`. Call it with `h`,
  `props` and `onEmit` and map its events to the parent's messages. It owns
  only whether its bottom sheet is open.
- `MobileImageToolbarProps`: the image width choices, the current width, the
  translated view labels, the current view, the zoom choices, the current
  zoom, the draft flag, the mark state and the labels.
  - `widths`: nonempty ordered width choices `{ value, label }`. `value` is the
    pixel width; `label` is the already translated pixel text, such as `390 px`.
  - `width`: the current pixel width.
  - `views` (`MobileImageToolbarViews`): the translated label of each view
    `side`, `stack`, `slider`, `fade` and `difference`.
  - `view` (`ImageView` from the shared review state): the current view.
  - `zooms`: ordered zoom choices `{ value, label }`. `value` is `"fit"` or a
    pixel percentage; `label` is the already translated text, such as
    `Illesztés` or `100%`.
  - `size` (`ImageSize` from the shared review state): the current zoom.
  - `draftOpen`: whether an editor draft is open. While true the width and
    view groups are disabled and report no change; the zoom group stays
    enabled.
  - `marks` (`MobileImageToolbarMarks`): `visible`, `drawing`, `canDraw` and
    `canToggleVisible`.
  - `labels` (`MobileImageToolbarLabels`): the translated settings title and
    hint, the corner close name, the width, view and size group names, the Done
    label, the marks title, the draw and cancel labels and the mobile hint.
- `MobileImageToolbarWidthChoice`, `MobileImageToolbarZoomChoice`,
  `MobileImageToolbarViews`, `MobileImageToolbarMarks` and
  `MobileImageToolbarLabels`: their schemas and types.
- `MobileImageToolbarEvents`: typed `ChangedWidth({ width })`,
  `ChangedView({ view })`, `ChangedSize({ size })`,
  `ChangedMarksVisible({ visible })` and `ChangedDrawing({ drawing })`. The
  component never changes the caller's values; the caller stores each value
  and passes it back as a prop. Opening and closing the sheet stay inside the
  component and emit no event.

The trigger button shows the current width with the smartphone icon, the view
icon and label, the fit icon with the `fit` accessible name or the numeric
zoom text, and the settings icon named by `labels.settings`. Opening it
renders the bottom sheet with the settings heading and description, the width
field with its formatted pixel value and the width choices, the view field
with its icon choices, the zoom choices and the full-width Done button. The
corner close button carries `review-desk-sheet-close` and the translated close
name. Width choices show their pixel number as text and their translated pixel
label as the accessible name; view choices show the original Lucide icons at
20 px and their translated labels as the accessible name; zoom choices show
their labels. The `side` and `stack` views show the two mark buttons: the
visibility button with the eye or eye-off icon and `aria-pressed`, and the
drawing button with `data-image-draw-toggle`, the pencil icon and the draw or
cancel label. Both are native buttons that honour `canToggleVisible` and
`canDraw`. The `slider`, `fade` and `difference` views show the mobile hint
instead. The toolkit owns the sheet focus, Escape dismissal, outside press and
trigger toggle.

## Styles

`@easter-review-desk/ui-mobile-image-toolbar/mobile-image-toolbar.css` holds
the styles. The integrator loads it after the active theme and after the
stylesheets of the shared controls it composes. TypeScript never imports CSS.
Selectors are limited to this package's `.review-desk-mobile-image-toolbar*`
classes and the shared sheet close class; they use the active theme's
variables and add no literal colours or global selectors. The trigger keeps
the original full width and 48 px height, the sheet the bottom placement, top
corner radius and scrollable maximum height, the choice groups the segment
background and spacing, and the marks row two equal buttons.

## Usage

```ts
MobileImageToolbar(h, {
  props: {
    widths: availableWidths.map((width) => ({
      value: width,
      label: t("editors.pixels", { width })
    })),
    width: model.width,
    views: {
      side: t("editors.side"),
      stack: t("editors.image.stack"),
      slider: t("editors.image.slider"),
      fade: t("editors.image.fade"),
      difference: t("editors.image.difference")
    },
    view: model.view,
    zooms: config.image.zooms.map((zoom) => ({
      value: zoom,
      label: zoom === "fit" ? t("editors.fit") : String(zoom) + "%"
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
      settings: t("editors.image.settings"),
      settingsHint: t("editors.image.settingsHint"),
      close: t("ui.close"),
      width: t("editors.image.width"),
      view: t("editors.image.view"),
      size: t("editors.image.size"),
      done: t("editors.image.done"),
      markTitle: t("editors.mark.title"),
      draw: t("editors.image.draw"),
      cancel: t("editors.cancel"),
      mobileHint: t("editors.image.mobileHint")
    }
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
parent harness. They cover the collapsed trigger, the fit and numeric zoom
content, the bottom sheet and its labelled and described title, every choice
group, keyboard focus movement, controlled updates and emitted events, the
Done and corner close controls, the marks row, its icons, labels and
disabled state, the mobile hint in all views without marks, draft-disabled
width and view choices, and caller-supplied labels and choices. Run the
focused test from this package with `mise exec -- bun run test`.
