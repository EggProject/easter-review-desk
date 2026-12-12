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
export type BridgeState = "checking" | "ready" | "missing" | "refused"
export type BridgeEvent = "ready" | "refused" | "timeout"

export function bridgeState(
  state: BridgeState,
  event: BridgeEvent
): BridgeState {
  if (event === "ready") return "ready"
  if (event === "refused" && (state === "checking" || state === "missing"))
    return "refused"
  if (event === "timeout" && state === "checking") return "missing"
  return state
}

export function parseBridgeMessage(data: unknown): BridgeMessage | null {
  if (typeof data !== "object" || data === null || Array.isArray(data))
    return null
  const prototype = Object.getPrototypeOf(data)
  if (prototype !== Object.prototype && prototype !== null) return null
  const value = data as Record<string, unknown>
  if (typeof value.id !== "string" || value.id.length > 100) return null
  const hasKeys = (...fields: string[]) => {
    const keys = Reflect.ownKeys(value)
    return (
      keys.length === fields.length + 2 &&
      ["reviewDesk", "id", ...fields].every((field) => keys.includes(field))
    )
  }
  const { id, reviewDesk } = value
  if (reviewDesk === "refused" && hasKeys()) return { reviewDesk, id }
  if (
    reviewDesk === "ready" &&
    hasKeys("version") &&
    typeof value.version === "string"
  )
    return { reviewDesk, id, version: value.version }
  if (
    reviewDesk === "capture-failed" &&
    hasKeys("error") &&
    typeof value.error === "string"
  )
    return { reviewDesk, id, error: value.error }
  if (
    reviewDesk === "captured" &&
    hasKeys("dataUrl", "x", "y", "viewportWidth") &&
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

export function captureGeometry(
  box: Box,
  visible: Box,
  answer: Pick<
    Extract<BridgeMessage, { reviewDesk: "captured" }>,
    "x" | "y" | "viewportWidth"
  >,
  picture: { naturalWidth: number; naturalHeight: number }
) {
  const crop = cropOf(visible, answer, picture)
  if (!box.width || !box.height || !crop.w || !crop.h) return null
  const scale = picture.naturalWidth / answer.viewportWidth
  const width = crop.w / scale
  const height = crop.h / scale
  return {
    crop,
    width,
    height,
    cut: {
      x: (crop.x / scale - box.left - answer.x) / box.width,
      y: (crop.y / scale - box.top - answer.y) / box.height,
      w: width / box.width,
      h: height / box.height,
    },
  }
}

export function captureErrorText(error: string): string {
  switch (error) {
    case "timeout":
      return "A bővítmény nem válaszolt időben."
    case "refused":
      return "A bővítmény ezt a címet nem szolgálja ki."
    case "empty":
      return "A keretből most semmi nem látszik a képernyőn."
    case "image":
      return "A képet nem sikerült feldolgozni."
    case "inactive":
      return "A kép csak akkor készül el, ha ez a fül van elöl."
    case "busy":
      return "Túl sok kép készül egyszerre. Próbáld újra."
    default:
      return "A böngésző nem adott képet."
  }
}
