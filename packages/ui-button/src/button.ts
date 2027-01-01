import { Button as KitButton } from "effect/ui/kit"
import type { ButtonElement, ButtonProps } from "effect/ui/kit"

export const Button = <Msg, R = never>(
  h: { readonly button: ButtonElement<Msg> },
  options: {
    readonly element?: ButtonElement<Msg, R> | undefined
    readonly props?: ButtonProps | undefined
    readonly onPress?: NoInfer<Msg> | undefined
    readonly variant?: "default" | "outline" | undefined
  } = {}
): ButtonElement<Msg, R> => {
  const { variant = "default", ...kitOptions } = options
  return KitButton(h, kitOptions)
    .class("review-desk-button")
    .attr("data-variant", variant)
}
