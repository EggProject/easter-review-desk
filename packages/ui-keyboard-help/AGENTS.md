# @easter-review-desk/ui-keyboard-help

The shared keyboard shortcut help dialog of the web application and the
Chrome extension. It wraps the headless `Dialog` of `effect/ui/kit` with the
original visible header, description and shortcut list, draws every key with
the shared `Kbd` of `@easter-review-desk/ui-kbd/kbd`, and reports close
requests and the settled state to its parent. The package has no copy of its
own: the caller supplies every translated label, shortcut key and description.

## Public entry

`@easter-review-desk/ui-keyboard-help/keyboard-help` exports:

- `KeyboardHelp`, a headless `Html.component`. Its `KeyboardHelpProps` are
  `open`, the translated `labels` (`{ title, description }`) and the ordered
  `shortcuts` array. Each `KeyboardHelpShortcut` has the visible `keys`, an
  optional `accessibleKeys` name for a symbol key, and the localized
  `description` of the action. When `accessibleKeys` is given, the visible
  `keys` text is hidden from assistive technology and the accessible name is
  drawn in a visually hidden span, as for the return arrow `⏎` with the
  translated Enter name.
- `KeyboardHelpLabels`, `KeyboardHelpShortcut` and `KeyboardHelpProps`:
  schema and type exports.
- `KeyboardHelpEvents`: `RequestedClose` with the kit dialog's `reason`
  (`"escape-key"`, `"outside-press"`, `"close-press"`, `"focus-out"`,
  `"close-watcher"` or `"trigger-press"`), and `Settled` with `open` after
  the enter or exit transition.

The dialog uses the kit `Dialog` for the top layer, focus trap, focus return,
Escape and outside press, and keeps the original structure and `data-slot`
values: `dialog` on the root, `dialog-portal`, `dialog-overlay`,
`dialog-content` on the popup, `dialog-header`, `dialog-title`,
`dialog-description`, and `kbd` on every key hint. The title and description
are visible, the popup is labelled and described through the kit's
`aria-labelledby` and `aria-describedby` wiring, and the dialog has no close
button, as in the original. The caller owns `open` and stores the new value
when it accepts a close request.

## Styles

`@easter-review-desk/ui-keyboard-help/keyboard-help.css` holds the scoped
styles. The integrator loads it after the active theme and after the shared
`@easter-review-desk/ui-kbd/kbd.css`; TypeScript sources never import CSS.
Selectors are limited to this package's `.review-desk-keyboard-help-*`
classes and their data attributes. The rules reproduce the original overlay
with its blur and fade, the centered popup with its maximum width, padding,
gap, corner radius, shadow and transition, the column header and description,
and the shortcut list rows with the action on the left and the key hint on
the right. The visually hidden span uses the same clip technique as the
original `sr-only` utility. Every colour, radius, shadow, font and motion rule
comes from the active theme's variables, and reduced motion turns the
transitions off.

## Usage

```ts
KeyboardHelp(h, {
  props: {
    open: model.helpOpen,
    labels: {
      title: t("navigation.keys.title"),
      description: t("navigation.keys.description")
    },
    shortcuts: [
      { keys: "J / ↓", description: t("navigation.keys.nextRow") },
      { keys: "K / ↑", description: t("navigation.keys.previousRow") },
      {
        keys: "⏎",
        accessibleKeys: t("key.enter"),
        description: t("navigation.keys.open")
      },
      { keys: "[", description: t("navigation.keys.previousItem") },
      { keys: "]", description: t("navigation.keys.nextItem") },
      { keys: t("key.escape"), description: t("navigation.keys.back") },
      {
        keys: `⌘${palette} / Ctrl ${palette}`,
        description: t("navigation.search")
      }
    ]
  },
  onEmit: {
    RequestedClose: ({ reason }) =>
      Message.RequestedCloseHelp({ reason }),
    Settled: ({ open }) => Message.SettledHelp({ open })
  }
})
```

Store the open state in the parent. Closing the dialog on
`RequestedClose` sets `open` to `false`; leaving it open refuses that close
request, as the kit dialog supports. A language change passes new `labels`
and `shortcuts`, and the open dialog updates in place.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`HtmlLocator`, `Locator`, `TestHost` and `TestGlobalEvents` on the real
component inside a parent harness. They cover the visible title, description
and ordered shortcut rows, the shared `Kbd` slots, the accessible name of the
return symbol, the absent close button, Escape and outside press closing with
their reasons, the translated labels updating while the dialog stays open,
and that the component carries no built-in text. Run the focused test from
this package with `mise exec -- bun run test`.

## Rules

Follow the root [AGENTS.md](../../AGENTS.md) and [REVIEW.md](../../REVIEW.md).
Keep the kit dialog's composition, focus management and dismissal behavior; do
not add focus handling, ARIA logic, built-in labels, new dependencies or
selectors of another package. The caller supplies every key and translation.
