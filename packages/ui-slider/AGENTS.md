# @easter-review-desk/ui-slider

The shared slider of the web application and the Chrome extension. It wraps
the headless `Slider` of `effect/ui/kit`, keeps its controlled value, step
grid, pointer and keyboard handling, hidden range inputs and ARIA contract,
and draws the track, range, thumb placement and shared styles of the original
component.

## Public entry

`@easter-review-desk/ui-slider/slider` exports:

- `Slider`, an `h`-first view function. It takes the caller's `h` and options:
  - `props`: the kit's `SliderProps` (`value` is required; `min`, `max`,
    `step`, `largeStep`, `minStepsBetweenValues`, `orientation`,
    `thumbCollisionBehavior` and `disabled` are optional).
  - `onEmit`: the kit's `SliderEvents` handler, either a callback or one
    handler per tag. `Moved` reports each value the user moves to and
    `Committed` the value once a key press or drag is done; both carry a
    number for a number value and an array for an array value. Store `Moved`
    and pass it back as `props.value`.
  - `ariaLabel` or `ariaLabels` per thumb: the accessible name of each range
    input. `ariaLabel` also names the group and is the fallback for a thumb
    without its own label.
  - `name` or `names` per thumb: the form field name of each range input.
  - `class` and `style`: extra root attributes from the caller.
- `SliderProps` and `SliderEvents` from the kit.

The root gets class `review-desk-slider`, `data-slot="slider"` and the
orientation and state data attributes of the kit. The control, track, range
and thumb are styled with classes `review-desk-slider-control`,
`review-desk-slider-track` (`data-slot="slider-track"`),
`review-desk-slider-range` (`data-slot="slider-range"`) and
`review-desk-slider-thumb` (`data-slot="slider-thumb"`). The range sits in the
`review-desk-slider-range-wrap` element, which marks a single or multiple
thumb slider with `data-range`. Thumbs use the kit's
`--slider-thumb-position` percentage with the edge alignment of the original
component, and the hidden range input stays the focusable `role="slider"`
element with the caller's name and label. The kit keeps the step grid from
`min`, arrow, Page, Home and End keys, Shift large steps, the disabled state
and pointer dragging. The control padding sets the travel of the thumb. Its
center follows the measured pointer scale at both ends of the track.

## Styles

`@easter-review-desk/ui-slider/slider.css` holds the shared styles. The
integrator loads it after the active theme; TypeScript sources never import
CSS. Selectors are limited to this package's `.review-desk-slider*` classes
and their own data and ARIA attributes. They use the active theme's variables
and add no literal colours or global selectors.

## Usage

```ts
Slider(h, {
  props: {
    value: model.volume,
    min: 0,
    max: 100,
    step: 1,
    orientation: "horizontal"
  },
  onEmit: {
    Moved: ({ value }) =>
      typeof value === "number"
        ? Message.MovedVolume({ value })
        : undefined,
    Committed: () => undefined
  },
  ariaLabel: labels.volume,
  name: "volume"
})
```

## Checks

Follow the root [development rules](../../AGENTS.md) and
[review guide](../../REVIEW.md). Tests use `@effect/vitest` with `HtmlScene`,
`HtmlPlay`, `TestHost` and `HtmlLocator` on the real component and a parent
harness. They cover the rendered structure and data slots, the labelled range
input, controlled keyboard updates with typed `Moved` and `Committed` events,
custom step, large step and min and max bounds, both orientations and the
disabled state. Run the focused test from this package with
`mise exec -- bun run test`.
