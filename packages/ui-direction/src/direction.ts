import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import {
  DirectionProvider as KitDirectionProvider,
  DirectionProviderDirection
} from "effect/ui/kit"

export { DirectionProviderDirection }

/**
 * Shares a reading direction with the kit components below it and hands the
 * resolved direction to the caller's view.
 */
export const DirectionProvider = <Msg, R = never>(
  h: Html.H<Msg>,
  options: {
    readonly key?: string | undefined
    readonly direction?: DirectionProviderDirection | undefined
    readonly view: (direction: DirectionProviderDirection) => View.Content<Msg, R>
  }
) =>
  KitDirectionProvider(h, {
    key: options.key,
    props: options.direction === undefined ? {} : { direction: options.direction },
    view: (directionProvider) =>
      h.div
        .class("review-desk-direction")
        .attr("data-slot", "direction-provider")
        .attr("dir", directionProvider.direction)
        .children(options.view(directionProvider.direction))
  })
