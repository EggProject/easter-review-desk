import type { HtmlAnchor, Marker, MarkPicture } from "./types"

export function sameWidth(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1
}

export function offeredWidth(
  width: number,
  widths: number[]
): number | undefined {
  return widths.find((item) => sameWidth(width, item))
}

type Rect = { x: number; y: number; w: number; h: number }
export type FrameMessage =
  | { desk: "ready" }
  | { desk: "status"; width: number; found: string[] }
  | ({ desk: "draft"; anchor: HtmlAnchor; width: number } & Rect)
  | { desk: "draft-cancel" }
  | ({
      desk: "picture"
      request: number
      src: string
      width: number
      height: number
    } & Rect)
  | { desk: "picture-failed"; request: number }

export type DeskMessage =
  | {
      desk: "marks"
      visible: boolean
      marks: ({
        id: string
        n: number
        selector: string
        selected: boolean
      } & Rect)[]
      draft: ({ selector: string } & Rect) | null
    }
  | { desk: "mode"; picking: boolean }
  | { desk: "reveal"; id: string }
  | ({ desk: "capture"; request: number; selector: string } & Rect)

export type LastPostedFrameState = { marks?: string; picking?: boolean }

export function frameMessagesToPost(
  last: LastPostedFrameState,
  serializedMarks: string,
  picking: boolean,
  force: boolean
): { marks: boolean; mode: boolean } {
  return {
    marks: force || serializedMarks !== last.marks,
    mode: force || picking !== last.picking,
  }
}

export type PictureRequestEvent<Pending> =
  | { desk: "start"; pending: Pending }
  | Extract<FrameMessage, { desk: "picture" | "picture-failed" }>
  | { desk: "timeout"; request: number }

export function updatePictureRequest<Pending extends { request: number }>(
  pending: Pending | null,
  event: PictureRequestEvent<Pending>
): {
  pending: Pending | null
  resolution: { pending: Pending; value: MarkPicture | null } | null
} {
  if (event.desk === "start")
    return {
      pending: event.pending,
      resolution: pending && { pending, value: null },
    }

  if (!pending || pending.request !== event.request)
    return { pending, resolution: null }

  let value: MarkPicture | null = null
  if (event.desk === "picture") {
    const { src, width, height, x, y, w, h } = event
    value = { src, width, height, x, y, w, h }
  }
  return { pending: null, resolution: { pending, value } }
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
  const { desk, width, request } = data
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
      if (anchor && rect) return { desk, anchor, width, ...rect }
      return
    }
    case "draft-cancel":
      return { desk }
    case "picture": {
      const { src, height } = data
      if (
        !isInteger(request) ||
        !isDimension(width, 20000) ||
        !isDimension(height, 20000)
      )
        return
      if (
        typeof src !== "string" ||
        src.length > 6000000 ||
        !src.startsWith("data:image/png;base64,")
      )
        return
      const rect = readRect(data)
      if (rect) return { desk, request, src, width, height, ...rect }
      return
    }
    case "picture-failed":
      if (isInteger(request)) return { desk, request }
      return
    default:
      return
  }
}

export function deskMarks(
  markers: Marker[],
  selectedId: string | undefined
): Extract<DeskMessage, { desk: "marks" }>["marks"] {
  return markers
    .flatMap(({ id, n, anchor, x, y, w, h }) =>
      anchor
        ? [
            {
              id,
              n,
              selector: anchor.selector,
              selected: id === selectedId,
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
