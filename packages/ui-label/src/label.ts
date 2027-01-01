import type { Html } from "effect/ui/html"

export type LabelElement<Msg, R = never> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"label">,
  HTMLLabelElement,
  "label"
>

export interface LabelOptions<Msg, R = never> {
  readonly element?: LabelElement<Msg, R> | undefined
  readonly htmlFor?: string | undefined
}

/**
 * A form label shared by the review clients. It takes the caller's translated
 * text as children and points its `for` attribute at the field's `id` when
 * `htmlFor` is given. Pass `element` to stack the label on a headless part,
 * such as a kit `Field` label.
 */
export const Label = <Msg, R = never>(
  h: { readonly label: LabelElement<Msg> },
  options: LabelOptions<Msg, R> = {}
): LabelElement<Msg, R> => {
  const element: LabelElement<Msg, R> = options.element ?? h.label
  const label = element
    .class("review-desk-label")
    .attr("data-slot", element.tag)
  const htmlFor = options.htmlFor
  return htmlFor === undefined ? label : label.attr("for", htmlFor)
}
