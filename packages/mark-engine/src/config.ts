import input from "../config.json"
import { decodePalette } from "./palette.ts"

function fields(value: unknown, ...keys: string[]): Record<string, unknown> {
  if (!record(value) || Object.keys(value).length !== keys.length ||
    !Object.keys(value).every((key) => keys.includes(key))) {
    throw new TypeError(`Expected mark-engine fields: ${keys.join(", ")}`)
  }
  return value
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function integer(value: unknown, minimum: number, maximum = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum
}

export function widths(value: unknown): value is [number, ...number[]] {
  return Array.isArray(value) && value.length > 0 &&
    Array.from(value).every((width: unknown) => integer(width, 1)) && new Set(value).size === value.length
}

export function decodeConfig(value: unknown) {
  const root = fields(value, "timing", "geometry", "overlay", "cancel", "palette", "test")
  const { redrawMs, draftMs } = fields(root.timing, "redrawMs", "draftMs")
  if (!integer(redrawMs, 0, 0x7fffffff) || !integer(draftMs, 0, 0x7fffffff))
    throw new RangeError("Invalid mark-engine timing")

  const { dragPx, widthTolerancePx, edgeTolerancePx } =
    fields(root.geometry, "dragPx", "widthTolerancePx", "edgeTolerancePx")
  if (!integer(dragPx, 0) || !integer(widthTolerancePx, 0) || !integer(edgeTolerancePx, 0))
    throw new RangeError("Invalid mark-engine geometry")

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
    timing: Object.freeze({ redrawMs, draftMs }),
    geometry: Object.freeze({ dragPx, widthTolerancePx, edgeTolerancePx }),
    overlay: Object.freeze({ zIndex, shadowMode, visible, picking, revealBlock } as const),
    cancel: Object.freeze({ key, event } as const),
    palette: decodePalette(root.palette),
    test: Object.freeze({ scrollOffsetPx, offeredWidthsPx: Object.freeze(offeredWidthsPx), unmatchedWidthPx }),
  })
}

export const markConfig = decodeConfig(input)
