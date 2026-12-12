export type AppRequest = {
  reviewDesk: "hello" | "capture"
  id: string
}

export type RuntimeRequest = AppRequest

export type AppReply =
  | { reviewDesk: "ready"; id: string; version: string }
  | { reviewDesk: "refused"; id: string }
  | { reviewDesk: "captured"; id: string; dataUrl: string }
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

export function parseAppRequest(value: unknown): AppRequest | null {
  const message = envelope(value)
  if (!message || !hasKeys(message)) return null
  if (message.reviewDesk !== "hello" && message.reviewDesk !== "capture") {
    return null
  }
  return message as AppRequest
}

export function parseRuntimeRequest(value: unknown): RuntimeRequest | null {
  return parseAppRequest(value)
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
        hasKeys(message, "dataUrl") &&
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
