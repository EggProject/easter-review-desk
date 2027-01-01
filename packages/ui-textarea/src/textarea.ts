import type { Html } from "effect/ui/html"

export interface TextareaProps {
  readonly value: string
  readonly disabled?: boolean | undefined
}

export type TextareaElement<Msg, R = never> = Html.VoidElement<
  Msg,
  R,
  Html.EventsOf<"textarea">,
  HTMLTextAreaElement,
  "textarea"
>

export interface TextareaOptions<Msg, R = never> {
  readonly element?: TextareaElement<Msg, R> | undefined
  readonly props: TextareaProps
  readonly onUpdate?:
    | ((event: { readonly value: string }) => NoInfer<Msg> | undefined)
    | undefined
}

/**
 * A multi-line text field shared by the review clients. It mirrors the kit
 * `Input` contract for a native `<textarea>`: the caller owns `value`, every
 * `input` event sends its value through `onUpdate`, and a disabled field sets
 * no handler. Native attributes such as `id`, `rows` and `placeholder` stay
 * with the caller.
 */
export const Textarea = <Msg, R = never>(
  h: { readonly textarea: TextareaElement<Msg> },
  options: TextareaOptions<Msg, R>
): TextareaElement<Msg, R> => {
  const { onUpdate, props } = options
  const disabled = props.disabled === true
  const element: TextareaElement<Msg, R> = options.element ?? h.textarea
  return element
    .class("review-desk-textarea")
    .attr("data-slot", "textarea")
    .forward((node) => {
      if (onUpdate !== undefined && node.handlers.input !== undefined) {
        throw new Error(
          "Textarea: the element already handles input, which onUpdate would replace. Send the message from onUpdate"
        )
      }
      const textarea = node
        .value(props.value)
        .attrs({
          "aria-disabled": undefined,
          "data-disabled": disabled ? "" : undefined
        })
        .disabled(disabled)
      return !disabled && onUpdate !== undefined
        ? textarea.on("input", ({ value }) => onUpdate({ value }))
        : textarea
    })
}
