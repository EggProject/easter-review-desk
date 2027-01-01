import type { Html } from "effect/ui/html"
import { Switch as KitSwitch } from "effect/ui/kit"
import type { SwitchButton, SwitchProps } from "effect/ui/kit"

export type { SwitchProps } from "effect/ui/kit"

export type SwitchSize = "default" | "sm"

export const Switch = <Msg, R = never>(
  h: Html.H<Msg>,
  options: {
    readonly props: SwitchProps
    readonly onToggle?:
      | ((event: { readonly checked: boolean }) => NoInfer<Msg> | undefined)
      | undefined
    readonly size?: SwitchSize | undefined
    readonly element?: SwitchButton<Msg, R> | undefined
  }
): SwitchButton<Msg, R> => {
  const size = options.size ?? "default"
  const root: SwitchButton<Msg, R> = options.element ?? h.button
  return KitSwitch(h, {
    props: options.props,
    onToggle: options.onToggle,
    view: (parts) =>
      parts.root(
        root
          .class("review-desk-switch")
          .attr("data-slot", "switch")
          .attr("data-size", size)
      ).children(
        parts.thumb(
          h.span
            .class("review-desk-switch-thumb")
            .attr("data-slot", "switch-thumb")
        )
      )
  })
}
