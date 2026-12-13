import { markerColor } from "./mark-colors"
import type { MarkColor, HtmlAnchor, Marker, MarkPicture } from "./types"

export function sameWidth(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1
}

export function offeredWidth(
  width: number,
  widths: number[]
): number | undefined {
  return widths.find((item) => sameWidth(width, item))
}

export type Rect = { x: number; y: number; w: number; h: number }
export type FrameMessage =
  | { desk: "ready" }
  | { desk: "status"; width: number; found: string[] }
  | ({ desk: "draft"; anchor: HtmlAnchor; width: number; view: Rect } & Rect)
  | { desk: "draft-cancel" }

export type DeskMessage =
  | {
      desk: "marks"
      visible: boolean
      marks: ({
        id: string
        n: number
        selector: string
        selected: boolean
        color?: MarkColor
      } & Rect)[]
      draft: ({ selector: string } & Rect) | null
    }
  | { desk: "mode"; picking: boolean }
  | { desk: "reveal"; id: string }

export type LastPostedFrameState = { marks?: string; picking?: boolean }

export function frameMessagesToPost(
  last: LastPostedFrameState,
  serializedMarks: string,
  picking: boolean,
  force: boolean,
  held: boolean
): { marks: boolean; mode: boolean } {
  return {
    marks: force || (!held && serializedMarks !== last.marks),
    mode: force || picking !== last.picking,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value)
}

function isDimension(value: unknown, limit: number): value is number {
  return isInteger(value) && value >= 1 && value <= limit
}

function fraction(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return
  return Math.max(0, Math.min(1, value))
}

function readRect(data: Record<string, unknown>): Rect | undefined {
  const x = fraction(data.x)
  const y = fraction(data.y)
  const w = fraction(data.w)
  const h = fraction(data.h)
  if (x === undefined || y === undefined || w === undefined || h === undefined)
    return
  return { x, y, w, h }
}

function readAnchor(value: unknown): HtmlAnchor | undefined {
  if (!isRecord(value)) return
  const { selector, text } = value
  if (
    typeof selector !== "string" ||
    selector.length < 1 ||
    selector.length > 4000
  )
    return
  if (typeof text !== "string") return
  return { selector, text: text.slice(0, 200) }
}

function readFound(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || value.length > 200) return
  const found: string[] = []
  for (const id of value) {
    if (typeof id !== "string" || id.length > 100) return
    found.push(id)
  }
  return found
}

export function frameToken(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    ""
  )
}

export function parseFrameMessage(
  data: unknown,
  token: string
): FrameMessage | undefined {
  if (!isRecord(data) || data.token !== token) return
  const { desk, width } = data
  switch (desk) {
    case "ready":
      return { desk }
    case "status": {
      if (!isDimension(width, 10000)) return
      const found = readFound(data.found)
      if (found) return { desk, width, found }
      return
    }
    case "draft": {
      if (!isDimension(width, 10000)) return
      const anchor = readAnchor(data.anchor)
      const rect = readRect(data)
      const view = isRecord(data.view) ? readRect(data.view) : undefined
      if (anchor && rect && view) return { desk, anchor, width, view, ...rect }
      return
    }
    case "draft-cancel":
      return { desk }
    default:
      return
  }
}

export function deskMarks(
  markers: Marker[],
  selectedId: string | undefined
): Extract<DeskMessage, { desk: "marks" }>["marks"] {
  return markers
    .flatMap(({ id, n, anchor, color, x, y, w, h }) =>
      anchor
        ? [
            {
              id,
              n,
              selector: anchor.selector,
              selected: id === selectedId,
              color: markerColor({ color }),
              x,
              y,
              w,
              h,
            },
          ]
        : []
    )
    .sort((a, b) => a.n - b.n)
}

export function pictureRect(
  view: Rect,
  cut: { x: number; y: number; w: number; h: number }
) {
  const left = Math.max(view.x, cut.x)
  const top = Math.max(view.y, cut.y)
  const right = Math.min(view.x + view.w, cut.x + cut.w)
  const bottom = Math.min(view.y + view.h, cut.y + cut.h)
  if (right <= left || bottom <= top) return { x: 0, y: 0, w: 0, h: 0 }
  return {
    x: (left - cut.x) / cut.w,
    y: (top - cut.y) / cut.h,
    w: (right - left) / cut.w,
    h: (bottom - top) / cut.h,
  }
}

export function draftPicture(
  view: Rect,
  result: { src: string; width: number; height: number; cut: Rect }
): MarkPicture {
  return {
    src: result.src,
    width: result.width,
    height: result.height,
    ...pictureRect(view, result.cut),
  }
}
