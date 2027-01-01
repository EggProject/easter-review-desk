import type { Html } from "effect/ui/html"

export type KbdElement<Msg, R = never> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"kbd">,
  HTMLElement,
  "kbd"
>

/**
 * A keyboard key or shortcut hint shared by the review clients. It renders a
 * `<kbd>` element with the shared class and the original `data-slot="kbd"`.
 * The caller supplies the displayed keys as children and can chain further
 * attributes such as `data-icon`.
 */
export const Kbd = <Msg>(h: Html.Tags<Msg>): KbdElement<Msg> => {
  const element: KbdElement<Msg> = h.kbd
  return element.class("review-desk-kbd").attr("data-slot", "kbd")
}

/**
 * A group of keyboard hints, rendered as the original nested `<kbd>` element
 * with `data-slot="kbd-group"`. The caller places `Kbd` parts or plain
 * separators inside it.
 */
export const KbdGroup = <Msg>(h: Html.Tags<Msg>): KbdElement<Msg> => {
  const element: KbdElement<Msg> = h.kbd
  return element.class("review-desk-kbd-group").attr("data-slot", "kbd-group")
}
