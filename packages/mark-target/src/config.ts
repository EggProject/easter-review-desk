import input from "@easter-review-desk/mark-drawing/config.json"
import { decodeGeometry, fields, integer } from "@easter-review-desk/mark-drawing/config"
import { decodePalette } from "@easter-review-desk/mark-drawing/palette"

export function widths(value: unknown): value is [number, ...number[]] {
  return Array.isArray(value) && value.length > 0 &&
    Array.from(value).every((width: unknown) => integer(width, 1)) && new Set(value).size === value.length
}

export function decodeConfig(value: unknown) {
  const root = fields(value, "timing", "geometry", "overlay", "cancel", "palette", "test")
  const { redrawMs } = fields(root.timing, "redrawMs")
  if (!integer(redrawMs, 0, 0x7fffffff))
    throw new RangeError("Invalid mark-engine timing")

  const geometry = decodeGeometry(root.geometry)
  const { widthTolerancePx } = geometry

  const { zIndex, shadowMode, visible, picking, revealBlock } =
    fields(root.overlay, "zIndex", "shadowMode", "visible", "picking", "revealBlock")
  if (!integer(zIndex, -0x80000000, 0x7fffffff) ||
    (shadowMode !== "open" && shadowMode !== "closed") ||
    typeof visible !== "boolean" || typeof picking !== "boolean" ||
    (revealBlock !== "start" && revealBlock !== "center" && revealBlock !== "end" && revealBlock !== "nearest"))
    throw new TypeError("Invalid mark-engine overlay")

  const { key, event } = fields(root.cancel, "key", "event")
  if ((key !== "Escape" && key !== "Enter" && key !== "Backspace" && key !== "Delete" &&
    !(typeof key === "string" && /^[\p{L}\p{N}\p{P}\p{S} ]$/u.test(key))) ||
    (event !== "keydown" && event !== "keyup"))
    throw new TypeError("Invalid mark-engine cancellation")

  const { scrollOffsetPx, offeredWidthsPx, unmatchedWidthPx } =
    fields(root.test, "scrollOffsetPx", "offeredWidthsPx", "unmatchedWidthPx")
  if (!integer(scrollOffsetPx, 0) || !widths(offeredWidthsPx) || !integer(unmatchedWidthPx, 1) ||
    offeredWidthsPx[0] <= widthTolerancePx + 1 ||
    offeredWidthsPx.some((width) => Math.abs(width - unmatchedWidthPx) <= widthTolerancePx))
    throw new RangeError("Invalid mark-engine test conditions")

  return Object.freeze({
    timing: Object.freeze({ redrawMs }),
    geometry,
    overlay: Object.freeze({ zIndex, shadowMode, visible, picking, revealBlock } as const),
    cancel: Object.freeze({ key, event } as const),
    palette: decodePalette(root.palette),
    test: Object.freeze({ scrollOffsetPx, offeredWidthsPx: Object.freeze(offeredWidthsPx), unmatchedWidthPx }),
  })
}

export const markConfig = decodeConfig(input)
