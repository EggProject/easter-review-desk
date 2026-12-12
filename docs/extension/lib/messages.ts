import type { Offset, ViewportOffset } from "./offset"

export type AppRequest = {
  reviewDesk: "hello" | "capture"
  id: string
}

export type FrameOffset = Offset & { reviewDesk: "offset"; id: string }
export type RuntimeOffset = FrameOffset & ViewportOffset
export type RuntimeRequest = AppRequest | RuntimeOffset

export type AppReply =
  | { reviewDesk: "ready"; id: string; version: string }
  | { reviewDesk: "refused"; id: string }
  | (ViewportOffset & { reviewDesk: "captured"; id: string; dataUrl: string })
  | { reviewDesk: "capture-failed"; id: string; error: string }

export type RuntimeReply = AppReply

function envelope(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null) return null
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) return null
  const message = value as Record<string, unknown>
  if (typeof message.id !== "string" || message.id.length > 100) return null
  return message
}

function hasKeys(message: Record<string, unknown>, ...fields: string[]) {
  const keys = Reflect.ownKeys(message)
  return (
    keys.length === fields.length + 2 &&
    ["reviewDesk", "id", ...fields].every((field) => keys.includes(field))
  )
}

function hasOffset(message: Record<string, unknown>) {
  return Number.isFinite(message.x) && Number.isFinite(message.y)
}

function hasViewportWidth(width: unknown) {
  return typeof width === "number" && Number.isFinite(width) && width > 0
}

export function parseAppRequest(value: unknown): AppRequest | null {
  const message = envelope(value)
  if (!message || !hasKeys(message)) return null
  if (message.reviewDesk !== "hello" && message.reviewDesk !== "capture") {
    return null
  }
  return message as AppRequest
}

export function parseFrameOffset(value: unknown): FrameOffset | null {
  const message = envelope(value)
  if (!message || message.reviewDesk !== "offset") return null
  if (!hasKeys(message, "x", "y") || !hasOffset(message)) return null
  return message as FrameOffset
}

export function parseRuntimeRequest(value: unknown): RuntimeRequest | null {
  const request = parseAppRequest(value)
  if (request) return request
  const message = envelope(value)
  if (!message || message.reviewDesk !== "offset") return null
  if (!hasKeys(message, "x", "y", "viewportWidth") || !hasOffset(message)) {
    return null
  }
  if (!hasViewportWidth(message.viewportWidth)) return null
  return message as RuntimeOffset
}

export function parseAppReply(value: unknown): AppReply | null {
  const message = envelope(value)
  if (!message) return null
  switch (message.reviewDesk) {
    case "ready":
      if (hasKeys(message, "version") && typeof message.version === "string") {
        return message as AppReply
      }
      break
    case "refused":
      if (hasKeys(message)) return message as AppReply
      break
    case "captured":
      if (
        hasKeys(message, "x", "y", "viewportWidth", "dataUrl") &&
        hasOffset(message) &&
        hasViewportWidth(message.viewportWidth) &&
        typeof message.dataUrl === "string" &&
        message.dataUrl.startsWith("data:image/png;base64,")
      ) {
        return message as AppReply
      }
      break
    case "capture-failed":
      if (hasKeys(message, "error") && typeof message.error === "string") {
        return message as AppReply
      }
      break
  }
  return null
}

export function parseRuntimeReply(value: unknown): RuntimeReply | null {
  return parseAppReply(value)
}

export function captureFailure(id: string, error: unknown): AppReply {
  return {
    reviewDesk: "capture-failed",
    id,
    error: error instanceof Error ? error.message : String(error),
  }
}
