import { Input as KitInput } from "effect/ui/kit"
import type { InputElement, InputProps } from "effect/ui/kit"

export type { InputElement, InputProps }

export interface InputOptions<Msg, R = never> {
  readonly element?: InputElement<Msg, R> | undefined
  readonly props: InputProps
  readonly onUpdate?:
    | ((event: { readonly value: string }) => NoInfer<Msg> | undefined)
    | undefined
}

/**
 * A single-line text input shared by the review clients. It keeps the kit
 * `Input` behavior: the value is owned by the caller, every `input` event
 * sends its value through `onUpdate`, and a disabled input sends nothing.
 * Native attributes such as `type`, `id` and `name` stay with the caller.
 */
export const Input = <Msg, R = never>(
  h: { readonly input: InputElement<Msg> },
  options: InputOptions<Msg, R>
): InputElement<Msg, R> =>
  KitInput(h, options)
    .class("review-desk-input")
    .attr("data-slot", "input")
