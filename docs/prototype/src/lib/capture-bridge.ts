export type Box = { left: number; top: number; width: number; height: number }
export type BridgeMessage =
  | { reviewDesk: "ready"; id: string; version: string }
  | { reviewDesk: "refused"; id: string }
  | { reviewDesk: "capture-failed"; id: string; error: string }
  | {
      reviewDesk: "captured"
      id: string
      dataUrl: string
      x: number
      y: number
      viewportWidth: number
    }
export type BridgeState = "checking" | "ready" | "missing"
export type BridgeEvent = "ready" | "refused" | "timeout"

export function bridgeState(
  state: BridgeState,
  event: BridgeEvent
): BridgeState {
  if (event === "ready") return "ready"
  if (state === "checking") return "missing"
  return state
}

export function parseBridgeMessage(data: unknown): BridgeMessage | null {
  if (typeof data !== "object" || data === null || Array.isArray(data))
    return null
  const value = data as Record<string, unknown>
  if (typeof value.id !== "string") return null
  const { id, reviewDesk } = value
  if (reviewDesk === "refused") return { reviewDesk, id }
  if (reviewDesk === "ready" && typeof value.version === "string")
    return { reviewDesk, id, version: value.version }
  if (reviewDesk === "capture-failed" && typeof value.error === "string")
    return { reviewDesk, id, error: value.error }
  if (
    reviewDesk === "captured" &&
    typeof value.dataUrl === "string" &&
    value.dataUrl.startsWith("data:image/png;base64,") &&
    typeof value.x === "number" &&
    Number.isFinite(value.x) &&
    typeof value.y === "number" &&
    Number.isFinite(value.y) &&
    typeof value.viewportWidth === "number" &&
    Number.isFinite(value.viewportWidth) &&
    value.viewportWidth > 0
  )
    return {
      reviewDesk,
      id,
      dataUrl: value.dataUrl,
      x: value.x,
      y: value.y,
      viewportWidth: value.viewportWidth,
    }
  return null
}

export function visibleBox(box: Box, clips: Box[]): Box {
  let { left, top, width, height } = box
  for (const clip of clips) {
    const right = Math.min(left + width, clip.left + clip.width)
    const bottom = Math.min(top + height, clip.top + clip.height)
    left = Math.max(left, clip.left)
    top = Math.max(top, clip.top)
    width = Math.max(0, right - left)
    height = Math.max(0, bottom - top)
  }
  return { left, top, width, height }
}

export function cropOf(
  frame: Box,
  answer: Pick<
    Extract<BridgeMessage, { reviewDesk: "captured" }>,
    "x" | "y" | "viewportWidth"
  >,
  picture: { naturalWidth: number; naturalHeight: number }
) {
  const scale = picture.naturalWidth / answer.viewportWidth
  const clamp = (value: number, max: number) =>
    Math.max(0, Math.min(max, Math.round(value * scale)))
  const left = clamp(frame.left + answer.x, picture.naturalWidth)
  const top = clamp(frame.top + answer.y, picture.naturalHeight)
  const right = clamp(frame.left + frame.width + answer.x, picture.naturalWidth)
  const bottom = clamp(
    frame.top + frame.height + answer.y,
    picture.naturalHeight
  )
  return {
    x: left,
    y: top,
    w: Math.max(0, right - left),
    h: Math.max(0, bottom - top),
  }
}
