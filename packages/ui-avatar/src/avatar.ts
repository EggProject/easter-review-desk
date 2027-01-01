import { Schema } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Avatar as KitAvatar } from "effect/ui/kit"
import type {
  AvatarImageLoadingStatus,
  AvatarImg,
  AvatarProps,
  AvatarSpan
} from "effect/ui/kit"

export type { AvatarProps } from "effect/ui/kit"

export const AvatarSize = Schema.Literals(["default", "sm", "lg"])

export type AvatarSize = typeof AvatarSize.Type

export interface AvatarParts<Msg> {
  readonly imageLoadingStatus: AvatarImageLoadingStatus
  readonly root: <R = never>(element: AvatarSpan<Msg, R>) => AvatarSpan<Msg, R>
  readonly image: <R = never>(
    element: AvatarImg<Msg, R>
  ) => AvatarImg<Msg, R> | undefined
  readonly fallback: <R = never>(
    element: AvatarSpan<Msg, R>
  ) => AvatarSpan<Msg, R> | undefined
}

/**
 * A user's picture with a fallback, sized by the shared avatar scale. The
 * caller draws the parts in its view; the kit loads the picture and decides
 * when the image or the fallback shows.
 */
export const Avatar = <Msg, R = never>(
  h: Html.H<Msg>,
  options: {
    readonly key?: string | undefined
    readonly props?: AvatarProps | undefined
    readonly size?: AvatarSize | undefined
    readonly class?: string | undefined
    readonly view: (avatar: AvatarParts<Msg>) => View.Content<Msg, R>
  }
) => {
  const size = options.size ?? "default"
  return KitAvatar(h, {
    key: options.key,
    props: options.props ?? {},
    view: (avatar) => {
      const parts: AvatarParts<Msg> = {
        imageLoadingStatus: avatar.imageLoadingStatus,
        root: <ElementR = never>(
          element: AvatarSpan<Msg, ElementR>
        ): AvatarSpan<Msg, ElementR> =>
          avatar.root(element)
            .class("review-desk-avatar", options.class)
            .attr("data-slot", "avatar")
            .attr("data-size", size),
        image: <ElementR = never>(
          element: AvatarImg<Msg, ElementR>
        ): AvatarImg<Msg, ElementR> | undefined =>
          avatar.image(element)
            ?.class("review-desk-avatar-image")
            .attr("data-slot", "avatar-image"),
        fallback: <ElementR = never>(
          element: AvatarSpan<Msg, ElementR>
        ): AvatarSpan<Msg, ElementR> | undefined =>
          avatar.fallback(element)
            ?.class("review-desk-avatar-fallback")
            .attr("data-slot", "avatar-fallback")
      }
      return options.view(parts)
    }
  })
}

export const AvatarBadge = <Msg>(h: Html.H<Msg>) =>
  h.span
    .class("review-desk-avatar-badge")
    .attr("data-slot", "avatar-badge")

export const AvatarGroup = <Msg>(h: Html.H<Msg>) =>
  h.div
    .class("review-desk-avatar-group")
    .attr("data-slot", "avatar-group")

export const AvatarGroupCount = <Msg>(h: Html.H<Msg>) =>
  h.div
    .class("review-desk-avatar-group-count")
    .attr("data-slot", "avatar-group-count")
