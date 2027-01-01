# @easter-review-desk/ui-sheet

A shared side panel for the web application and the Chrome extension. It gives
the headless `Dialog` of `effect/ui/kit` the sheet look and the parts a client
composes: a trigger, a backdrop, a panel anchored to an edge, a heading, a
description, a close button and the static header and footer wrappers. The
consumer supplies all content, labels and translated text and owns whether the
panel is open.

## Public entry

`@easter-review-desk/ui-sheet/sheet` exports:

- `Sheet`, a headless `Html.component` wrapping the kit's `Dialog`. It takes
  the kit dialog props in `SheetProps` plus `side`: `"top"`, `"right"`,
  `"bottom"` or `"left"`, `"right"` by default. Its `view` closure receives the
  decorated parts `trigger`, `portal`, `backdrop`, `viewport`, `popup`, `title`,
  `description`, `close`, `initialFocus` and `finalFocus`, plus the kit's plain
  values such as `open` and `openMethod`. The `close` part is a general close
  button decorated only with `data-slot="sheet-close"`; the caller opts a close
  button into the corner look with the `review-desk-sheet-close` class.
- `SheetEvents`: typed `RequestedOpen` (`triggerId`), `RequestedClose`
  (`reason`, a kit `DialogDismissReason`) and `Settled` (`open`). Store the new
  `open` and pass it back as a prop. Escape dismissal, focus trapping, the
  initial focus and returning focus to the trigger stay in the kit dialog.
- `SheetHeader` and `SheetFooter`: stateless `h`-first view functions that
  return a `div` the caller chains and fills.
- `SheetSide`, `SheetProps` and `SheetEvents` schema and type exports.

`@easter-review-desk/ui-sheet/sheet.css` holds the styles. The integrator loads
it after the active theme; no TypeScript file imports CSS. The parts write
`data-slot` values `sheet-trigger`, `sheet-portal`, `sheet-overlay`,
`sheet-content`, `sheet-title`, `sheet-description` and `sheet-close`, and the
popup carries `data-side`.

## Usage

```ts
Sheet(h, {
  props: { open: model.open, side: "left" },
  onEmit: {
    RequestedOpen: ({ triggerId }) => Message.Open({ triggerId }),
    RequestedClose: ({ reason }) => Message.Close({ reason }),
    Settled: ({ open }) => Message.Settled({ open })
  },
  view: (sheet) =>
    h.div(
      sheet.trigger(h.button).children(strings.openFilters),
      sheet.portal(h.div)?.children(
        sheet.backdrop(h.div),
        sheet.popup(h.div).children(
          SheetHeader(h).children(
            sheet.title(h.h2).children(strings.title),
            sheet.description(h.p).children(strings.description)
          ),
          body,
          SheetFooter(h).children(
            sheet.close(h.button).children(strings.close)
          )
        )
      )
    )
})
```

The close button can also stack the shared `Button` from
`@easter-review-desk/ui-button/button`:
`Button(h, { element: sheet.close(h.button) }).children(strings.close)`.

A corner close button gets the optional `review-desk-sheet-close` class from
the caller, for example
`sheet.close(h.button.class("review-desk-sheet-close")).attr("aria-label", strings.close)`.
Without that class a close button stays in normal flow, so a corner close and a
labeled footer close can be rendered together and each closes the sheet.

## Content and styles

The view closure is the consumer's code: every label, body node and message
handler belongs to the consumer, so two sheets can show different content,
languages and actions. The panel shows nothing of its own and adds no default
copy.

Keep the kit's parts and data attributes and do not add focus management of
your own. Style only this package's `.review-desk-sheet-*` classes and use the
active theme's CSS variables; never use a fixed colour, a global selector such
as `html`, `body` or `:root`, or another package's selector. The
`.review-desk-sheet-close` styles apply only when the caller adds that class to
a close part; they reset the native button into the corner control and, through
the `[data-slot]` selector, also win over the shared button variants.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). The tests use `@effect/vitest` with
`HtmlPlay` and `TestHost` on the real `Sheet` and its parent harness. They
cover opening from the trigger, accessible title and description wiring,
translated content, content messages, the close button, an outside press and
the emitted events. Run the focused test from this package with
`mise exec -- bun run test`.
