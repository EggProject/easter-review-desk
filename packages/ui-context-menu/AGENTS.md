# @easter-review-desk/ui-context-menu

The shared context menu of the web application and the Chrome extension. It
owns no application state and no copy. It wraps the headless `Menu` of
`effect/ui/kit` with the context-trigger part, keeps the kit's state and event
contract, applies the original positional defaults, and adds the shared
styles, `data-slot` attributes and inset and destructive item variants.

## Positioning defaults

The original React component placed its popup to the right of the pointer,
aligned to the start, with a 4 px alignment offset and no side offset. The
package applies `side: "right"`, `align: "start"`, `alignOffset: 4` and
`sideOffset: 0` before it passes the props to the kit's `Menu`. Every explicit
positioning prop the caller passes wins over the default. The stylesheet adds
no offsets of its own; the kit's positioner writes the resolved position.

## Public entry

`@easter-review-desk/ui-context-menu/context-menu` exports:

- `ContextMenu`, a headless `Html.component`. The caller passes the kit's
  `ContextMenuProps` (`open`, `items` with `value`, `label` and optional
  `disabled`, plus optional positioning and behaviour fields), handles every
  event through `onEmit`, and draws the menu in a `view` closure. The typed
  `ContextMenuEvents` are the kit menu events without the filter query:
  `RequestedOpen` (`reason` and `triggerId`), `RequestedClose` (`reason`),
  `Picked` (`value` and optional `checked`), `Highlighted` (`value` and
  `reason`) and `Settled` (`open`). `RequestedOpen` and `RequestedClose` keep
  the caller's open state in charge; `Picked` reports the chosen value. An
  item whose entry in `items` has `disabled: true` carries `aria-disabled` and
  `data-disabled` and cannot be picked.
- `ContextMenuEvents` and `ContextMenuProps` schema and type exports.

The `view` closure receives these parts:

- `trigger(element)`: the area that opens the menu on a right click, on a
  touch long press, or from the keyboard with the Menu key or Shift+F10. It
  gets class `review-desk-context-menu-trigger`, `data-slot="context-menu-trigger"`
  and the kit's `tabindex="0"` unless the caller sets its own.
- `portal(element)` and `content(element)`: the kit's positioner and popup,
  with `data-slot="context-menu-portal"` and `data-slot="context-menu-content"`.
- `item({ element, value, closeOnClick, inset, variant })`: one menu item,
  where `variant` is `"default"` or `"destructive"` and `inset` adds the inset
  padding. It gets class `review-desk-context-menu-item`,
  `data-slot="context-menu-item"`, `data-variant` and `data-inset` when
  inset.
- `finalFocus(element)`: marks the target that receives focus when the menu
  closes, as in the kit menu.

All labels and item text come from the caller already translated; the package
has no literal text of its own.

The kit opens the popup at the pointer on a right click, or against the
trigger from the keyboard with the first enabled item highlighted. Escape,
Tab and an outside press ask for the close, and focus returns to the element
that had it before the menu opened. The kit moves focus only after the parent
accepts a close.

## Usage

```ts
ContextMenu(h, {
  props: { open: model.open, items },
  onEmit: {
    RequestedOpen: ({ reason, triggerId }) =>
      Message.RequestedOpenMenu({ reason, triggerId }),
    RequestedClose: ({ reason }) =>
      Message.RequestedCloseMenu({ reason }),
    Picked: ({ value }) => Message.PickedItem({ value }),
    Highlighted: () => undefined,
    Settled: () => undefined
  },
  view: (menu) =>
    h.div(
      menu.trigger(h.div.class("row")).children(strings.more),
      menu.portal(h.div).children(
        menu.content(h.div).children(
          menu.item({ element: h.div, value: "change" }).children(
            strings.change
          ),
          menu
            .item({ element: h.div, value: "accept", variant: "destructive" })
            .children(strings.accept)
        )
      )
    )
})
```

With `items` such as
`[{ value: "change", label: strings.change }, { value: "accept", label: strings.accept, disabled: true }]`,
the right click opens the menu at the pointer, the disabled item is marked
and does not pick, the enabled item reports `Picked` and asks to close with
`item-press`, and Escape asks to close with `escape-key`.

## Styles

`@easter-review-desk/ui-context-menu/context-menu.css` holds the shared
styles. The integrator loads it after the active theme; no TypeScript file
imports CSS. Selectors are limited to the package's
`.review-desk-context-menu-*` classes and their own data attributes. They use
the active theme's variables and add no literal colours or global selectors.
The popup keeps the original minimum width, available height, rounding,
surface, elevation, ring, entry and exit transition, and side slide; items
keep the compact padding, rounding, accent highlight, inset padding and
destructive and disabled appearance.

## Rules

Follow the root [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the kit's composition and event contract; do not duplicate menu state,
keyboard handling, focus management or ARIA logic, and do not add built-in
copy or new dependencies. Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `HtmlLocator` and `TestHost` on the real Effect components. They
cover the static parts and original defaults, opening on a right click and
from the keyboard, the highlighted first item, a disabled item that cannot be
picked, picking with a click and Enter, closing on Escape and the emitted
close reasons. The browser tests in the test kit check focus return after the
menu closes. Run the focused test from this package with
`mise exec -- bun run test`.
