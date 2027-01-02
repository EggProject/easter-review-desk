import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { Shot } from "@easter-review-desk/domain-schemas/media"
import {
  ArchivedThumbnail,
  ArchivedThumbnailProps,
  ArchivedThumbnailSvg
} from "../src/archived-thumbnail.ts"

const rasterShot: Shot = {
  id: "shot-raster",
  src: "/media/archived-shot.png",
  width: 800,
  measuredWidth: 800,
  height: 600,
  capturedAt: "2026-01-01T00:00:00.000Z",
  commit: "abc1234"
}

const svgShot: Shot = {
  ...rasterShot,
  id: "shot-svg",
  src: "/media/archived-diagram.svg"
}

const uppercaseSvgShot: Shot = {
  ...rasterShot,
  id: "shot-svg-upper",
  src: "/media/archived-diagram.SVG"
}

const altText = "Screenshot at 800 px"

const Preview = Html.component({
  name: "ArchivedThumbnailPreview",
  props: ArchivedThumbnailProps,
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.class("archived-thumbnail-preview").children(
      ArchivedThumbnail(h, h.props)
    )
})

const previewProps = (
  shot: Shot,
  svg?: ArchivedThumbnailSvg
): ArchivedThumbnailProps => ({
  shot,
  alt: altText,
  ...(svg === undefined ? {} : { svg })
})

const image = Locator.tag("img")

describe("ArchivedThumbnail", () => {
  it.effect("renders a raster source directly with full width and rounded corners", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(
        Preview,
        previewProps(rasterShot)
      )

      scene
        .expect(image)
        .toHaveCount(1)
        .expect(image)
        .toHaveAttributes({
          class: "review-desk-archived-thumbnail",
          src: rasterShot.src,
          alt: altText
        })
    }))

  it.effect("renders an SVG source only with an object URL for the same source", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Preview, previewProps(svgShot))

      yield* play.expect(image).toHaveCount(0)

      play.root.setProps(previewProps(svgShot, {
        source: "/media/other.svg",
        url: "blob:stale-svg"
      }))
      yield* play.expect(image).toHaveCount(0)

      play.root.setProps(previewProps(rasterShot, {
        source: rasterShot.src,
        url: "blob:unused"
      }))
      yield* play.expect(image).toHaveCount(1)
      yield* play.expect(image).toHaveAttributes({
        src: rasterShot.src,
        alt: altText
      })

      play.root.setProps(previewProps(svgShot, {
        source: svgShot.src,
        url: "blob:current-svg"
      }))
      yield* play.expect(image).toHaveCount(1)
      yield* play.expect(image).toHaveAttributes({
        src: "blob:current-svg",
        alt: altText
      })

      play.root.setProps(previewProps(svgShot, {
        source: svgShot.src,
        url: "blob:replacement-svg"
      }))
      yield* play.expect(image).toHaveAttribute(
        "src",
        "blob:replacement-svg"
      )

      expect(play.root.emitted).toStrictEqual([])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it.effect("detects the SVG extension without regard to case", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(
        Preview,
        previewProps(uppercaseSvgShot)
      )
      const url = "blob:uppercase-svg"

      yield* play.expect(image).toHaveCount(0)

      play.root.setProps(previewProps(uppercaseSvgShot, {
        source: uppercaseSvgShot.src,
        url
      }))
      yield* play.expect(image).toHaveAttributes({
        class: "review-desk-archived-thumbnail",
        src: url,
        alt: altText
      })
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())))

  it("decodes the SVG object URL schema only with nonempty source and URL", () => {
    const decode = Schema.decodeUnknownSync(
      ArchivedThumbnailSvg
    )

    expect(decode({ source: "/media/diagram.svg", url: "blob:diagram" }))
      .toStrictEqual({
        source: "/media/diagram.svg",
        url: "blob:diagram"
      })
    expect(() => decode({ source: "", url: "blob:diagram" })).toThrow()
    expect(() => decode({ source: "/media/diagram.svg", url: "" })).toThrow()
  })
})
