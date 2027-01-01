# @easter-review-desk/ui-kbd

The shared keyboard hint of the web application and the Chrome extension.
`src/kbd.ts` exports `Kbd` and `KbdGroup`, two view functions over `h.kbd`
that keep the original semantic `<kbd>` elements, the `data-slot="kbd"` and
`data-slot="kbd-group"` attributes and the `review-desk-kbd` and
`review-desk-kbd-group` classes. The caller supplies all displayed keys as
children; the package holds no key names or copy.

## Public entry

`@easter-review-desk/ui-kbd/kbd` exports `Kbd`, `KbdGroup` and `KbdElement`.

- `Kbd(h)` renders one key hint. Chain further attributes such as
  `data-icon` and add any content:
  `Kbd(h).attr("data-icon", "inline-end").children(shortcut)`. Several nodes
  may be children of one hint, such as a modifier, a plus sign and a key.
- `KbdGroup(h)` renders the outer `<kbd>` of a shortcut group. Place `Kbd`
  parts or a plain separator between them and chain attributes such as
  `aria-label`.

Both functions take `h` first and return a chainable element builder, as the
shared `Button` does. A key hint is not focusable and takes no pointer input.

`@easter-review-desk/ui-kbd/kbd.css` holds the shared styles. The integrator
loads it after the active theme; TypeScript sources never import CSS. The
styles keep the original height, minimum width, padding, radius, muted
surface, text size and weight, selectable-off text, the size of nested icons
without a `size-*` class, the inverted colors inside a tooltip content slot,
and the dark tooltip surface, using only the hint classes, the tooltip slot
attribute and the active theme variables.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlLocator` and the real Effect components. Run the focused test from this
package with `mise exec -- bun run test`.
