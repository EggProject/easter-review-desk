import { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import {
  ToggleGroup as KitToggleGroup,
  ToggleGroupEvents,
  ToggleGroupProps
} from "effect/ui/kit"
import type { ToggleGroupOrientation } from "effect/ui/kit"

export { ToggleGroupEvents, ToggleGroupProps }
export type { ToggleGroupOrientation }

export type ToggleGroupVariant = "default" | "segment" | "outline"

export type ToggleGroupSize = "default" | "sm" | "lg"

export interface ToggleGroupElement<Tag extends string = string>
  extends View.PartTarget<Tag> {
  readonly elementAttrs: Readonly<Record<string, string>>
  class(...tokens: ReadonlyArray<Html.ClassToken>): this
  attr(name: string, value: string | undefined): this
  key(key: string): this
}

export interface ToggleGroupParts {
  readonly value: ReadonlyArray<string>
  readonly disabled: boolean
  readonly multiple: boolean
  readonly orientation: ToggleGroupOrientation
  readonly root: <B extends ToggleGroupElement<"div">>(
    builder: B
  ) => ReturnType<B["attr"]>
  readonly item: <B extends ToggleGroupElement<"button">>(
    options: { readonly element: B; readonly value: string }
  ) => ReturnType<B["attr"]>
}

const styleWithGap = (
  style: string | undefined,
  spacing: number
): string => {
  const gap = "--gap:" + String(spacing)
  return style === undefined || style.trim() === ""
    ? gap
    : style.replace(/;\s*$/, "") + ";" + gap
}

const decorateRoot = <B extends ToggleGroupElement<"div">>(
  element: B,
  variant: ToggleGroupVariant,
  size: ToggleGroupSize,
  spacing: number
): B =>
  element
    .class("review-desk-toggle-group")
    .attr("data-slot", "toggle-group")
    .attr("data-variant", variant)
    .attr("data-size", size)
    .attr("data-spacing", String(spacing))
    .attr("style", styleWithGap(element.elementAttrs.style, spacing))

const decorateItem = <B extends ToggleGroupElement<"button">>(
  element: B,
  variant: ToggleGroupVariant,
  size: ToggleGroupSize,
  spacing: number
): B =>
  element
    .class("review-desk-toggle-group-item")
    .attr("data-slot", "toggle-group-item")
    .attr("data-variant", variant)
    .attr("data-size", size)
    .attr("data-spacing", String(spacing))

export const ToggleGroup = <Msg, RV = never>(
  h: Html.H<Msg>,
  options: {
    readonly key?: string | undefined
    readonly props: ToggleGroupProps
    readonly onEmit?:
      | View.Child.Options<
        ToggleGroupProps,
        ToggleGroupEvents,
        NoInfer<Msg>
      >["onEmit"]
      | undefined
    readonly variant?: ToggleGroupVariant | undefined
    readonly size?: ToggleGroupSize | undefined
    readonly spacing?: number | undefined
    readonly view: (
      parts: ToggleGroupParts
    ) => View.Content<NoInfer<Msg>, RV>
  }
) => {
  const variant = options.variant ?? "default"
  const size = options.size ?? "default"
  const spacing = options.spacing ?? 2
  return KitToggleGroup(h, {
    key: options.key,
    props: options.props,
    onEmit: options.onEmit,
    view: (parts) => {
      const root = View.wrapPart(
        parts.root,
        <B extends ToggleGroupElement<"div">>(
          element: B
        ): ReturnType<B["attr"]> =>
          parts.root(decorateRoot(element, variant, size, spacing))
      )
      const item = View.wrapPart(
        parts.item,
        <B extends ToggleGroupElement<"button">>(
          options: { readonly element: B; readonly value: string }
        ): ReturnType<B["attr"]> =>
          parts.item({
            element: decorateItem(
              options.element,
              variant,
              size,
              spacing
            ),
            value: options.value
          })
      )
      return options.view({
        value: parts.value,
        disabled: parts.disabled,
        multiple: parts.multiple,
        orientation: parts.orientation,
        root,
        item
      })
    }
  })
}
