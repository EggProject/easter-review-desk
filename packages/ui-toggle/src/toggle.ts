import { Toggle as KitToggle } from "effect/ui/kit"
import type { ToggleElement, ToggleProps } from "effect/ui/kit"

export type { ToggleProps } from "effect/ui/kit"

export type ToggleVariant = "default" | "segment" | "outline"

export type ToggleSize = "default" | "sm" | "lg"

export const Toggle = <Msg, R = never>(
  h: { readonly button: ToggleElement<Msg> },
  options: {
    readonly element?: ToggleElement<Msg, R> | undefined
    readonly props: ToggleProps
    readonly onToggle?:
      | ((event: { readonly pressed: boolean }) => NoInfer<Msg> | undefined)
      | undefined
    readonly variant?: ToggleVariant | undefined
    readonly size?: ToggleSize | undefined
  }
): ToggleElement<Msg, R> =>
  KitToggle(h, {
    element: options.element,
    props: options.props,
    onToggle: options.onToggle
  })
    .class("review-desk-toggle")
    .attrs({
      "data-slot": "toggle",
      "data-variant": options.variant ?? "default",
      "data-size": options.size ?? "default"
    })
