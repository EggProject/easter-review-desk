import { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import {
  RadioGroup as KitRadioGroup,
  RadioGroupEvents,
  RadioGroupProps
} from "effect/ui/kit"

export { RadioGroupEvents, RadioGroupProps }

export interface RadioGroupElement<Tag extends string = string>
  extends View.PartTarget<Tag> {
  readonly elementAttrs: Readonly<Record<string, string>>
  class(...tokens: ReadonlyArray<Html.ClassToken>): this
  attr(name: string, value: string | undefined): this
  key(key: string): this
}

export interface RadioGroupParts {
  readonly value: string | null
  readonly disabled: boolean
  readonly readOnly: boolean
  readonly required: boolean
  readonly invalid: boolean
  readonly root: <B extends RadioGroupElement<"div">>(
    builder: B
  ) => ReturnType<B["attr"]>
  readonly radio: <B extends RadioGroupElement<"button">>(
    options: { readonly element: B; readonly value: string }
  ) => ReturnType<B["attr"]>
  readonly indicator: <B extends RadioGroupElement<"span">>(
    options: {
      readonly element: B
      readonly value: string
      readonly keepMounted?: boolean | undefined
    }
  ) => ReturnType<B["attr"]> | undefined
}

const decorateRoot = <B extends RadioGroupElement<"div">>(
  element: B
): B =>
  element
    .class("review-desk-radio-group")
    .attr("data-slot", "radio-group")

const decorateRadio = <B extends RadioGroupElement<"button">>(
  element: B
): B =>
  element
    .class("review-desk-radio-group-item")
    .attr("data-slot", "radio-group-item")

export const RadioGroup = <Msg, RV = never>(
  h: Html.H<Msg>,
  options: {
    readonly props: RadioGroupProps
    readonly onEmit?:
      | View.Child.Options<
        RadioGroupProps,
        RadioGroupEvents,
        NoInfer<Msg>
      >["onEmit"]
      | undefined
    readonly view: (
      parts: RadioGroupParts
    ) => View.Content<NoInfer<Msg>, RV>
  }
) =>
  KitRadioGroup(h, {
    props: options.props,
    onEmit: options.onEmit,
    view: (parts) => {
      const root = View.wrapPart(
        parts.root,
        <B extends RadioGroupElement<"div">>(
          element: B
        ): ReturnType<B["attr"]> =>
          parts.root(decorateRoot(element))
      )
      const radio = View.wrapPart(
        parts.radio,
        <B extends RadioGroupElement<"button">>(
          options: { readonly element: B; readonly value: string }
        ): ReturnType<B["attr"]> =>
          parts.radio({
            element: decorateRadio(options.element),
            value: options.value
          })
      )
      const indicator = View.wrapPart(
        parts.indicator,
        <B extends RadioGroupElement<"span">>(
          options: {
            readonly element: B
            readonly value: string
            readonly keepMounted?: boolean | undefined
          }
        ): ReturnType<B["attr"]> | undefined => {
          const decorated = options.element
            .class("review-desk-radio-group-indicator")
            .attr("data-slot", "radio-group-indicator")
          return parts.indicator({
            element: decorated,
            value: options.value,
            keepMounted: options.keepMounted
          })
        }
      )
      return options.view({
        value: parts.value,
        disabled: parts.disabled,
        readOnly: parts.readOnly,
        required: parts.required,
        invalid: parts.invalid,
        root,
        radio,
        indicator
      })
    }
  })
