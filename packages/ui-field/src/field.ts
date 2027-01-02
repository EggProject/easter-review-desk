import { Label } from "@easter-review-desk/ui-label/label"
import type { LabelElement, LabelOptions } from "@easter-review-desk/ui-label/label"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

export type FieldOrientation = "vertical" | "horizontal" | "responsive"

export type FieldLegendVariant = "legend" | "label"

export interface FieldOptions {
  readonly orientation?: FieldOrientation | undefined
  readonly invalid?: boolean | undefined
  readonly disabled?: boolean | undefined
}

export type FieldLabelElement<Msg, R = never> = LabelElement<Msg, R>

export type FieldLabelOptions<Msg, R = never> = LabelOptions<Msg, R>

export interface FieldErrorEntry {
  readonly message?: string | undefined
}

export interface FieldErrorOptions<Msg, R = never> {
  readonly children?: View.Input<Msg, R> | undefined
  readonly errors?: ReadonlyArray<FieldErrorEntry | undefined> | undefined
}

/**
 * The container of one field, its label, description and error shared by the
 * review clients. It renders the original `role="group"` element with
 * `data-slot="field"`, the orientation as `data-orientation` and the
 * `data-invalid` and `data-disabled` flags the caller states. The caller
 * composes the parts as children.
 */
export const Field = <Message>(
  h: Html.Tags<Message>,
  options: FieldOptions = {}
) => {
  const orientation = options.orientation ?? "vertical"
  return h.div
    .class("review-desk-field")
    .attr("data-slot", "field")
    .attr("role", "group")
    .attr("data-orientation", orientation)
    .attrs({
      "data-invalid": options.invalid === true ? "true" : undefined,
      "data-disabled": options.disabled === true ? "true" : undefined
    })
}

/**
 * A group of several fields under one or more legends. It renders the
 * original `<fieldset>` with `data-slot="field-set"`.
 */
export const FieldSet = <Message>(h: Html.Tags<Message>) =>
  h.fieldset.class("review-desk-field-set").attr("data-slot", "field-set")

/**
 * The legend naming a field set or a group of controls. `variant` is
 * `"legend"` (the default) or `"label"`, written as `data-variant`.
 */
export const FieldLegend = <Message>(
  h: Html.Tags<Message>,
  variant: FieldLegendVariant = "legend"
) =>
  h.legend
    .class("review-desk-field-legend")
    .attr("data-slot", "field-legend")
    .attr("data-variant", variant)

/**
 * A container laying out a group of fields with the original `field-group`
 * container and `data-slot="field-group"`.
 */
export const FieldGroup = <Message>(h: Html.Tags<Message>) =>
  h.div.class("review-desk-field-group").attr("data-slot", "field-group")

/**
 * The column inside a horizontal or responsive field that holds its label,
 * control and description. It renders `data-slot="field-content"`.
 */
export const FieldContent = <Message>(h: Html.Tags<Message>) =>
  h.div.class("review-desk-field-content").attr("data-slot", "field-content")

/**
 * The form label of a field. It wraps the shared `Label` from
 * `@easter-review-desk/ui-label/label` and keeps its `htmlFor` to focus and
 * name the control by its `id`, adding class `review-desk-field-label` and
 * `data-slot="field-label"`. It stacks on a kit field label through
 * `element`.
 */
export const FieldLabel = <Msg, R = never>(
  h: { readonly label: LabelElement<Msg> },
  options: FieldLabelOptions<Msg, R> = {}
): FieldLabelElement<Msg, R> =>
  Label(h, options)
    .class("review-desk-field-label")
    .attr("data-slot", "field-label")

/**
 * The helper text of a field. It renders a paragraph with class
 * `review-desk-field-description` and `data-slot="field-description"`. The
 * caller supplies translated text as children and links it through
 * `aria-describedby` when wanted.
 */
export const FieldDescription = <Message>(h: Html.Tags<Message>) =>
  h.p
    .class("review-desk-field-description")
    .attr("data-slot", "field-description")

const hasContent = <Msg, R>(content: View.Input<Msg, R> | undefined): boolean => {
  if (content === undefined || content === null || content === false) return false
  if (typeof content === "string") return content.length > 0
  if (Array.isArray(content)) return content.length > 0
  return true
}

const errorContent = <Msg, R>(
  h: Html.Tags<Msg>,
  children: View.Input<Msg, R> | undefined,
  errors: ReadonlyArray<FieldErrorEntry | undefined> | undefined
): View.Input<Msg, R> | undefined => {
  if (hasContent(children)) return children
  if (errors === undefined || errors.length === 0) return undefined
  const unique = new Map<string | undefined, FieldErrorEntry | undefined>()
  for (const error of errors) {
    unique.set(error?.message, error)
  }
  const uniqueErrors = [...unique.values()]
  if (uniqueErrors.length === 1) {
    const message = uniqueErrors[0]?.message
    return message === undefined || message === "" ? undefined : message
  }
  const hasMessage = uniqueErrors.some((error) => {
    const message = error?.message
    return message !== undefined && message !== ""
  })
  if (!hasMessage) return undefined
  const list: View.Input<Msg, R> = h.ul
    .class("review-desk-field-error-list")
    .children(
      uniqueErrors.map((error, index) => {
        const message = error?.message
        return message !== undefined && message !== ""
          ? h.li.key(String(index)).children(message)
          : undefined
      })
    )
  return list
}

/**
 * The error message of a field, announced with `role="alert"`. It renders
 * its `children` when given; otherwise it reads `errors`, removes repeated
 * messages, ignores empty entries, renders one message as text and several
 * distinct messages as a list. An empty result renders nothing.
 */
export const FieldError = <Msg, R = never>(
  h: Html.Tags<Msg>,
  options: FieldErrorOptions<Msg, R> = {}
) => {
  const content = errorContent<Msg, R>(h, options.children, options.errors)
  if (content === undefined) return undefined
  return h.div
    .class("review-desk-field-error")
    .attr("data-slot", "field-error")
    .attr("role", "alert")
    .children(content)
}
