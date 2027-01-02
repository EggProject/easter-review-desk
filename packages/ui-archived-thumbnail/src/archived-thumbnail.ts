import { Schema } from "effect"
import type { Html } from "effect/ui/html"
import { Shot } from "@easter-review-desk/domain-schemas/media"

const THUMBNAIL_CLASS = "review-desk-archived-thumbnail"

/**
 * The object URL the caller prepared from the archived SVG bytes. `source`
 * names the shot source the URL belongs to, so a URL prepared for a previous
 * shot is never shown for a newer one.
 */
export const ArchivedThumbnailSvg = Schema.Struct({
  source: Schema.NonEmptyString,
  url: Schema.NonEmptyString
})
export type ArchivedThumbnailSvg = typeof ArchivedThumbnailSvg.Type

export const ArchivedThumbnailProps = Schema.Struct({
  shot: Shot,
  alt: Schema.NonEmptyString,
  svg: Schema.optional(ArchivedThumbnailSvg)
})
export type ArchivedThumbnailProps = typeof ArchivedThumbnailProps.Type

const isSvgSource = (source: string): boolean =>
  source.toLowerCase().endsWith(".svg")

const imageSource = (
  shot: Shot,
  svg: ArchivedThumbnailSvg | undefined
): string | undefined => {
  if (!isSvgSource(shot.src)) return shot.src
  return svg !== undefined && svg.source === shot.src ? svg.url : undefined
}

/**
 * The archived picture preview of a decision. A raster or data-URL source is
 * shown directly. An SVG archive source is shown only after the caller has
 * turned its fetched bytes into an `image/svg+xml` object URL and supplied it
 * with the same source; until then, and after the source changes, nothing is
 * rendered. The component starts no request and reports no error.
 */
export const ArchivedThumbnail = <Message>(
  h: Html.Tags<Message>,
  props: ArchivedThumbnailProps
) => {
  const source = imageSource(props.shot, props.svg)
  if (source === undefined) return undefined
  return h.img
    .class(THUMBNAIL_CLASS)
    .attr("src", source)
    .attr("alt", props.alt)
}
