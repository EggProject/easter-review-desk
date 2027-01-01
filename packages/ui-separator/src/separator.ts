import { Separator as KitSeparator } from "effect/ui/kit"
import type { SeparatorElement, SeparatorProps } from "effect/ui/kit"

export type { SeparatorElement, SeparatorProps }

export interface SeparatorOptions<Msg, R = never> {
  readonly element?: SeparatorElement<Msg, R> | undefined
  readonly props?: SeparatorProps | undefined
  readonly decorative?: boolean | undefined
}

/**
 * A horizontal or vertical divider shared by the review clients. It wraps the
 * headless `Separator` of `effect/ui/kit`, so its role, orientation
 * attributes and decorative handling stay in the kit. A `decorative`
 * separator is hidden from assistive technology with `role="none"` and keeps
 * no `aria-orientation`.
 */
export const Separator = <Msg, R = never>(
  h: { readonly div: SeparatorElement<Msg> },
  options: SeparatorOptions<Msg, R> = {}
): SeparatorElement<Msg, R> => {
  const { decorative = false, ...kitOptions } = options
  const separator = KitSeparator(h, kitOptions)
    .class("review-desk-separator")
    .attr("data-slot", "separator")
  return decorative ? separator.attr("role", "none") : separator
}
