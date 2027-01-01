# @easter-review-desk/ui-collapsible

The shared collapsible section of the web application and the Chrome
extension. It wraps the headless `Collapsible` of `effect/ui/kit`, keeps its
controlled open state, panel lifecycle, ARIA and keyboard contract, and adds
the shared `data-slot` attributes, styles and static trigger and content
helpers of the original component.

## Public entry

`@easter-review-desk/ui-collapsible/collapsible` exports:

- `Collapsible`, a headless `Html.component` around the kit collapsible. It
  takes the kit's `CollapsibleProps`: the required `open` value, plus
  `disabled`, `keepMounted` (`true` or `"css"`), `hiddenUntilFound` and
  `holdExit`. Handle the kit's `CollapsibleEvents` through `onEmit`. Its `view`
  closure receives the decorated parts:
  - `root`: the container, with class `review-desk-collapsible` and
    `data-slot="collapsible"`.
  - `trigger`: the native button, with class `review-desk-collapsible-trigger`
    and `data-slot="collapsible-trigger"`.
  - `panel`: the content element with class `review-desk-collapsible-content`
    and `data-slot="collapsible-content"`; the part returns `undefined` while
    the panel is closed unless `keepMounted` or `hiddenUntilFound` keeps it
    mounted. The kit's `open`, `disabled`, `mounted` and `transitionStatus`
    values stay available.
- `CollapsibleEvents`: `Toggled` with `open` and `reason` (`"trigger-press"`
  or `"find-in-page"`), and `Settled` with `open`. Store the reported `open`
  and pass it back as the prop.
- `CollapsibleTrigger` and `CollapsibleContent`: static `h`-first helpers that
  return the chainable trigger button and content div with the shared classes
  and `data-slot` attributes. Pass them to the `trigger` and `panel` parts:
  `collapsible.trigger(CollapsibleTrigger(h))` and
  `collapsible.panel(CollapsibleContent(h))`. The caller adds all children,
  text and attributes; the panel content and trigger label always belong to
  the caller.
- `CollapsibleProps` and `CollapsibleEvents` schema and type exports.

The kit keeps `aria-expanded`, `aria-controls`, the panel `id`, the hidden
state and native button Enter and Space activation. The consumer supplies the
content and labels and mounts the component in its own view.

## Styles

`@easter-review-desk/ui-collapsible/collapsible.css` holds the minimal shared
reset and the hidden panel rule. The integrator loads it after the active
theme; TypeScript sources never import CSS. Selectors are limited to this
package's `.review-desk-collapsible*` classes and their own attributes; they
use the active theme's variables and add no literal colours or global
selectors.

## Usage

```ts
Collapsible(h, {
  props: { open: model.open },
  onEmit: {
    Toggled: ({ open, reason }) => Message.ToggledDetails({ open, reason }),
    Settled: ({ open }) => Message.SettledDetails({ open })
  },
  view: (collapsible) =>
    collapsible.root(h.div).children(
      collapsible
        .trigger(CollapsibleTrigger(h))
        .children(labels.more),
      collapsible
        .panel(CollapsibleContent(h))
        ?.children(labels.details)
    )
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlPlay`,
`TestHost` and `HtmlLocator` on the real component and a parent harness. They
cover the closed and open states, the trigger's ARIA wiring, parent supplied
content, the static helpers, `keepMounted` panels, disabled state and the
typed events. Run the focused test from this package with
`mise exec -- bun run test`.
