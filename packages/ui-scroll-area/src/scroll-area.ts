import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { ScrollArea as KitScrollArea } from "effect/ui/kit"
import type {
  ScrollAreaOrientation,
  ScrollAreaProps
} from "effect/ui/kit"

export type {
  ScrollAreaOrientation,
  ScrollAreaProps
} from "effect/ui/kit"

/**
 * A scrollable region with the kit's measuring mount and custom scrollbars.
 * The caller supplies the content; the default draws the vertical bar.
 */
export const ScrollArea = <Msg, Children extends View.Children<Msg> = []>(
  h: Html.H<Msg>,
  options: {
    readonly key?: string | undefined
    readonly props?: ScrollAreaProps | undefined
    readonly class?: string | undefined
    readonly orientation?: ScrollAreaOrientation | "both" | undefined
    readonly children?: Children | undefined
  }
) => {
  const orientation = options.orientation ?? "vertical"
  const orientations: ReadonlyArray<ScrollAreaOrientation> =
    orientation === "both" ? ["vertical", "horizontal"] : [orientation]
  return KitScrollArea(h, {
    key: options.key,
    props: options.props ?? {},
    view: (scrollArea) =>
      scrollArea.root(
        h.div
          .class("review-desk-scroll-area", options.class)
          .attr("data-slot", "scroll-area")
      ).children(
        scrollArea.viewport(
          h.div
            .class("review-desk-scroll-area-viewport")
            .attr("data-slot", "scroll-area-viewport")
        ).children(
          scrollArea.content(
            h.div
              .class("review-desk-scroll-area-content")
              .attr("data-slot", "scroll-area-content")
          ).children(options.children)
        ),
        ...orientations.map((axis) =>
          scrollArea.scrollbar({
            element: h.div
              .class("review-desk-scroll-area-scrollbar")
              .attr("data-slot", "scroll-area-scrollbar"),
            thumb: h.div
              .class("review-desk-scroll-area-thumb")
              .attr("data-slot", "scroll-area-thumb"),
            orientation: axis,
            keepMounted: true
          })
        ),
        scrollArea.corner(
          h.div
            .class("review-desk-scroll-area-corner")
            .attr("data-slot", "scroll-area-corner")
        )
      )
  })
}
