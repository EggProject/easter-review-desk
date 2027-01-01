# @easter-review-desk/ui-progress

The shared progress bar of the web application and the Chrome extension. It
wraps the headless `Progress` of `effect/ui/kit` and keeps the label, value,
track, indicator, minimum, maximum and indeterminate state. The original
`ProgressLabel`, `ProgressValue`, `ProgressTrack` and `ProgressIndicator`
responsibilities are the kit's decorated label, value, track and indicator
parts drawn inside this wrapper.

## Public entry

`@easter-review-desk/ui-progress/progress` exports `Progress` and the kit's
`ProgressProps` and `ProgressStatus` types. Call it with the parent's `h` and
an options object:

- `props`: the kit progress props: `value` (`null` for indeterminate), `min`,
  `max` and `valueText`.
- `label`: optional content for the labelled progress part. The root's
  `aria-labelledby` points at it.
- `value`: `true` to draw the value part with the kit's default percentage
  text, or content to draw in its place. Omit it to draw no visible value.
- `children`: optional extra content before the track, with any message
  handlers.
- `ariaLabel`: optional accessible name for a bar drawn without a label.
- `class`: optional extra CSS classes for the root.
- `key`: optional child key, needed when several progress bars share a parent.

```ts
Progress(h, {
  props: { value: 50 },
  label: "Uploading",
  value: true
})
```

The root keeps the kit's `role="progressbar"`, `aria-valuemin`,
`aria-valuemax`, `aria-valuenow`, `aria-valuetext` and its `data-progressing`,
`data-complete` and `data-indeterminate` attributes. The indicator keeps the
kit's inline width for a known value and no width while indeterminate. The
visible parts carry `data-slot` values `progress`, `progress-label`,
`progress-value`, `progress-track` and `progress-indicator`.

## Styles

`@easter-review-desk/ui-progress/progress.css` holds the scoped
`.review-desk-progress-*` rules. The root wraps the parts, the label and value
use the shared type and muted tokens, and the track and indicator use the
muted, primary and corner theme variables. The integrator loads the stylesheet
after the active theme; no TypeScript file imports CSS.

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`
and `HtmlLocator` on the real progress bar. They cover the label, default and
custom value content, the minimum and maximum, clamping, the indeterminate
state with and without `valueText`, and child messages. Run the focused test
from this package with `mise exec -- bun run test`.
