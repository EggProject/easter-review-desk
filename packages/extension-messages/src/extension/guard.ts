import settings from "@easter-review-desk/domain-schemas/config.json" with { type: "json" }
import type { CaptureReply } from "./reply.ts"
import type { CaptureRequest } from "./request.ts"

// The same checks as the schemas, without the Effect runtime, for the script that runs in every frame of every page.
export const hasExactStringFields = <Key extends string>(value: unknown, ...keys: Key[]): value is Record<Key, string> => {
  if (typeof value !== "object" || value === null) return false
  const prototype: unknown = Reflect.getPrototypeOf(value)
  const own = Reflect.ownKeys(value)
  return (prototype === Object.prototype || prototype === null) && own.length === keys.length &&
    keys.every((key) => own.includes(key) && typeof Reflect.get(value, key) === "string")
}

export const isCaptureRequest = (value: unknown): value is CaptureRequest =>
  hasExactStringFields(value, "reviewDesk", "id") && value.id.length <= settings.envelopeIdLength &&
  (value.reviewDesk === "hello" || value.reviewDesk === "capture")

export const isCaptureReply = (value: unknown): value is CaptureReply =>
  (hasExactStringFields(value, "reviewDesk", "id") && value.id.length <= settings.envelopeIdLength &&
    value.reviewDesk === "refused") ||
  (hasExactStringFields(value, "reviewDesk", "id", "version") && value.id.length <= settings.envelopeIdLength &&
    value.reviewDesk === "ready") ||
  (hasExactStringFields(value, "reviewDesk", "id", "error") && value.id.length <= settings.envelopeIdLength &&
    value.reviewDesk === "capture-failed") ||
  (hasExactStringFields(value, "reviewDesk", "id", "dataUrl") && value.id.length <= settings.envelopeIdLength &&
    value.reviewDesk === "captured" && value.dataUrl.startsWith("data:image/png;base64,"))
