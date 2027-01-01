# @easter-review-desk/ui-direction

The shared reading-direction provider of the web application and the Chrome
extension. It wraps the headless `DirectionProvider` of `effect/ui/kit`, keeps
`ltr` and `rtl` navigation for the controls below it, and gives the caller the
resolved direction so markup can carry the matching `dir` attribute.

## Public entry

`@easter-review-desk/ui-direction/direction` exports `DirectionProvider` and
the kit's `DirectionProviderDirection` schema. Call it with the parent's `h`
and an options object:

- `direction`: `"ltr"` (the default) or `"rtl"`.
- `view`: receives the resolved direction and returns the content.
- `key`: optional child key, needed when several providers share one parent.

```ts
DirectionProvider(h, {
  direction: "rtl",
  view: (direction) =>
    h.section.attr("dir", direction).children(content)
})
```

The wrapper renders a `display: contents` element with `data-slot`
`direction-provider` and the matching `dir` attribute, so descendants inherit
the direction in the browser as well as through the kit's shared state. The
caller supplies every label, element and message handler in its view.

## Styles

`@easter-review-desk/ui-direction/direction.css` holds the scoped
`.review-desk-direction` rule. The integrator loads it after the active theme;
no TypeScript file imports CSS.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`
and `HtmlLocator` on the real provider. They cover the default and explicit
directions, nested providers, the `dir` attribute and child messages. Run the
focused test from this package with `mise exec -- bun run test`.
