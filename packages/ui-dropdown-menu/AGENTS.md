# @easter-review-desk/ui-dropdown-menu

The shared dropdown menu of the web application and the Chrome extension. It
owns no application state and no copy. It wraps the headless `Menu` of
`effect/ui/kit`, keeps the kit's events and state contract, and adds the shared
styles, `data-slot` attributes, inset and destructive item variants, check and
chevron icons, and indicator wrappers.

## Public entry

`@easter-review-desk/ui-dropdown-menu/dropdown-menu` exports:

- `DropdownMenu`, a headless component. The caller passes the kit's `MenuProps`
  (`open`, `items` and optional positioning and behaviour fields), handles the
  kit's `MenuEvents` through `onEmit`, and draws the menu in a `view` closure.
  `RequestedOpen` and `RequestedClose` keep the caller's open state in charge;
  `Picked` returns the chosen value and the checkbox or radio state. A root
  menu and every submenu are separate `DropdownMenu` instances; a submenu takes
  `parentItem` and its own `open` state.
- `DropdownMenuShortcut`, a static `h`-first helper returning the chainable
  shortcut span for an item label.

The `view` closure receives these parts:

- `trigger({ element, ...options })` — the menu button part, with the trigger's
  ref kept for the Escape focus restoration.
- `portal(element)` and `content(element)` — the top-layer positioner and the
  root popup (`data-slot="dropdown-menu-content"`).
- `subContent(element)` — the popup of a nested submenu
  (`data-slot="dropdown-menu-sub-content"`).
- `group({ element, group })`, `label({ element, group, inset })`,
  `separator(element)` and `radioGroup(element)`.
- `item({ element, value, closeOnClick, inset, variant })`, where `variant` is
  `"default"` or `"destructive"`.
- `checkboxItem({ element, value, closeOnClick, inset })` and
  `radioItem({ element, value, closeOnClick, inset })`, with their indicator
  span and check icon rendered automatically. The caller still supplies the
  item's `checked` value in `items`.
- `submenuTrigger(element, { inset })`. Apply it to the element passed to the
  parent's `item`, as the kit requires:
  `dropdownMenu.item({ element: shareMenu.submenuTrigger(h.div), value: "share" })`.
  The resulting item keeps `data-slot="dropdown-menu-sub-trigger"` and the
  chevron icon.

All labels, shortcut text and item labels come from the caller already
translated; the package has no literal text of its own.

After Escape the component restores focus to the trigger through its ref, in
addition to the kit's own final focus. The kit still owns disabled items,
keyboard navigation, typeahead, submenu opening, selection and ARIA state.

## Styles

`@easter-review-desk/ui-dropdown-menu/dropdown-menu.css` holds the shared
styles. The integrator loads it after the active theme; TypeScript sources
never import CSS. Selectors are limited to the package's
`.review-desk-dropdown-menu-*` classes and their own data attributes. They use
the active theme's variables and add no literal colours or global selectors.

## Usage

```ts
// in a component view
DropdownMenu(h, {
  props: { open: model.open, items },
  onEmit: {
    RequestedOpen: () => Message.RequestedOpenMenu(),
    RequestedClose: () => Message.RequestedCloseMenu(),
    Picked: ({ value, checked }) =>
      Message.PickedItem({ value, checked }),
    Highlighted: () => undefined,
    RequestedQuery: () => undefined,
    Settled: () => undefined
  },
  view: (menu) =>
    h.div(
      menu.trigger({ element: h.button }).children(labels.trigger),
      menu.portal(h.div).children(
        menu.content(h.div).children(
          menu.item({ element: h.div, value: "archive" }).children(
            labels.archive,
            DropdownMenuShortcut(h).children(labels.shortcut)
          )
        )
      )
    )
})
```

## Rules

Follow the root [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the kit's composition and event contract; do not duplicate menu state,
keyboard handling or ARIA logic, and do not add built-in copy or new
dependencies. Keep selectors scoped and use theme variables. Tests use
`@effect/vitest` with `HtmlScene`, `HtmlPlay`, `HtmlLocator` and the real
Effect components. Run a focused test from this package with
`mise exec -- bun run test`.
