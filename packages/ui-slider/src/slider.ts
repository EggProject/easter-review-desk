import { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import {
  Slider as KitSlider,
  SliderEvents,
  SliderProps
} from "effect/ui/kit"

export { SliderEvents, SliderProps }

const SLIDER_SLOT = "slider" as const

const inputFor = <Msg>(
  h: Html.H<Msg>,
  index: number,
  options: {
    readonly ariaLabel?: string | undefined
    readonly ariaLabels?: ReadonlyArray<string> | undefined
    readonly name?: string | undefined
    readonly names?: ReadonlyArray<string> | undefined
  }
) => {
  const label =
    options.ariaLabels?.[index] ?? options.ariaLabel
  const name = options.names?.[index] ?? options.name
  let input = h.input
  if (label !== undefined) input = input.attr("aria-label", label)
  if (name !== undefined) input = input.attr("name", name)
  return input
}

export const Slider = <Msg>(
  h: Html.H<Msg>,
  options: {
    readonly props: SliderProps
    readonly onEmit?:
      | View.Child.Options<
        SliderProps,
        SliderEvents,
        NoInfer<Msg>
      >["onEmit"]
      | undefined
    readonly ariaLabel?: string | undefined
    readonly ariaLabels?: ReadonlyArray<string> | undefined
    readonly name?: string | undefined
    readonly names?: ReadonlyArray<string> | undefined
    readonly class?: string | undefined
    readonly style?: string | undefined
  }
) =>
  KitSlider(h, {
    props: options.props,
    onEmit: options.onEmit,
    view: (slider) => {
      const multiple = slider.values.length > 1
      return slider
        .root(
          h.div
            .class(options.class, "review-desk-slider")
            .attr("data-slot", SLIDER_SLOT)
            .attr("aria-label", options.ariaLabel)
            .attr("style", options.style)
        )
        .children(
          slider
            .control(h.div.class("review-desk-slider-control"))
            .children(
              slider
                .track(
                  h.div
                    .class("review-desk-slider-track")
                    .attr("data-slot", "slider-track")
                )
                .children(
                  h.div
                    .class("review-desk-slider-range-wrap")
                    .attr(
                      "data-range",
                      multiple ? "multiple" : "single"
                    )
                    .children(
                      slider.indicator(
                        h.div
                          .class("review-desk-slider-range")
                          .attr("data-slot", "slider-range")
                      )
                    )
                ),
              slider.values.map((_value, index) =>
                slider.thumb({
                  element: h.div
                    .class("review-desk-slider-thumb")
                    .attr("data-slot", "slider-thumb")
                    .key(String(index)),
                  input: inputFor(h, index, options),
                  index
                })
              )
            )
        )
    }
  })
