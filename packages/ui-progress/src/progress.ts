import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Progress as KitProgress } from "effect/ui/kit"
import type { ProgressProps } from "effect/ui/kit"

export type { ProgressProps, ProgressStatus } from "effect/ui/kit"

/**
 * A progress bar whose value, range and status come from the kit. The caller
 * supplies the label and optional extra content; the track and indicator are
 * drawn after them.
 */
export const Progress = <Msg, Children extends View.Children<Msg> = []>(
  h: Html.H<Msg>,
  options: {
    readonly key?: string | undefined
    readonly props: ProgressProps
    readonly class?: string | undefined
    readonly ariaLabel?: string | undefined
    readonly label?: View.Input<Msg> | undefined
    readonly value?: View.Input<Msg> | true | undefined
    readonly children?: Children | undefined
  }
) => {
  const root = h.div
    .class("review-desk-progress", options.class)
    .attr("data-slot", h.progress.tag)
  const namedRoot = options.ariaLabel === undefined
    ? root
    : root.attr("aria-label", options.ariaLabel)
  return KitProgress(h, {
    key: options.key,
    props: options.props,
    view: (progress) => {
      const label = options.label === undefined
        ? undefined
        : progress.label(
          h.span
            .class("review-desk-progress-label")
            .attr("data-slot", "progress-label")
        ).children(options.label)
      const value = options.value === undefined
        ? undefined
        : options.value === true
        ? progress.value(
          h.span
            .class("review-desk-progress-value")
            .attr("data-slot", "progress-value")
        )
        : progress.value(
          h.span
            .class("review-desk-progress-value")
            .attr("data-slot", "progress-value")
        ).children(options.value)
      return progress.root(namedRoot).children(
        label,
        value,
        options.children,
        progress.track(
          h.div
            .class("review-desk-progress-track")
            .attr("data-slot", "progress-track")
        ).children(
          progress.indicator(
            h.div
              .class("review-desk-progress-indicator")
              .attr("data-slot", "progress-indicator")
          )
        )
      )
    }
  })
}
