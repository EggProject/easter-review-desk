# @easter-review-desk/ui-resizable

The shared resizable panel group of the web application and the Chrome
extension. It replaces the React resizable panels wrapper with an Effect UI
component that keeps complementary panel percentages, minimum and maximum
sizes, keyboard and pointer resizing, the separator ARIA contract and the
shared styles of the original component.

## Public entry

`@easter-review-desk/ui-resizable/resizable` exports:

- `Resizable`, an `h`-first view function. It takes the caller's `h` and
  options:
  - `panels`: the panels in order, each with its `content` and optional
    `defaultSize`, `minSize` and `maxSize` percentages. Sibling panel shares
    always add up to 100 percent. A panel can also set `minSizePx` in pixels.
    The group observes the width for a horizontal layout and the height for
    a vertical one. The larger of the two minimums applies after a resize
    as well as during a drag or a keyboard adjustment.
  - `orientation`: `"horizontal"` (the default, side by side) or
    `"vertical"` (stacked).
  - `sizes`: optional controlled panel percentages. Without it the component
    keeps the layout itself and starts from `defaultSize` or equal shares.
  - `step`: the keyboard step in percentage points, `5` by default.
  - `disabled`: disables the separators and their input.
  - `withHandle`: adds the inner grip bar to every separator.
  - `handleLabel`: the accessible name of every separator.
  - `class`: extra class tokens on the group.
  - `onEmit`: handler for `ResizableEvents`. `Resized` receives `{ sizes }`
    with the new panel percentages after a keyboard or pointer change.
- `ResizableEvents`, `ResizableProps`, `ResizablePanel` and
  `ResizableOrientation` types and event schema.

The group root gets class `review-desk-resizable-panel-group`,
`role="group"`, `data-slot="resizable-panel-group"`, `aria-orientation` and
`data-orientation`. Each panel gets class `review-desk-resizable-panel`,
`data-slot="resizable-panel"`, `data-index` and its share in `data-size` and
the inline flex-grow style. Each separator gets class
`review-desk-resizable-handle`, `data-slot="resizable-handle"`,
`role="separator"`, `aria-orientation` across the split, `aria-valuenow`,
`aria-valuemin`, `aria-valuemax`, the caller's label and `tabindex="0"`
unless disabled. A separator with `withHandle` contains the
`review-desk-resizable-handle-bar` grip. Arrow keys along the split move the
separator by `step`; Home and End move it to the bounds of the adjacent
panels, and a press drags it with pointer capture using the measured group
size. Initial shares and later movements respect panel limits. Primary
pointer release applies the last position, including a return to the start
or a release before measurement completes.

## Styles

`@easter-review-desk/ui-resizable/resizable.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-resizable-*`
classes and their own data and ARIA attributes. They use the active theme's
variables and add no literal colours or global selectors.

## Usage

```ts
Resizable(h, {
  panels: [
    { content: labels.inbox, defaultSize: 50 },
    { content: labels.decisions, defaultSize: 50 }
  ],
  orientation: "horizontal",
  withHandle: true,
  handleLabel: labels.resizePanels,
  onEmit: {
    Resized: ({ sizes }) => Message.ResizedPanels({ sizes })
  }
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost`, `TestHtmlHost` and `HtmlLocator` on the real component
and a parent harness. They cover complementary panel sizes, the separator
role, ARIA values and handle bar, arrow, Home and End keys, minimum and
maximum limits, controlled sizes, horizontal and vertical pointer dragging
through the measured group, ignored other pointers and the disabled state.
Run the focused test from this package with `mise exec -- bun run test`.
