import { Predicate, Schema } from "effect"
import {
  BoundFrameReady,
  FrameToken,
  type FrameMessage,
  type Rect,
} from "@easter-review-desk-mcp/contract/frame/messages"

const width = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10000 }))
const rect = { x: Schema.Finite, y: Schema.Finite, w: Schema.Finite, h: Schema.Finite }
const anchor = Schema.Struct({
  selector: Schema.String.check(Schema.isBetweenLength(1, 4000)),
  text: Schema.String,
})
const decodeDraft = Schema.decodeUnknownOption(Schema.Struct({
  width, anchor, view: Schema.Struct(rect), ...rect,
}))
const ids = Schema.Array(Schema.String.check(Schema.isMaxLength(100))).check(Schema.isMaxLength(200))
const decodeStatus = Schema.decodeUnknownOption(Schema.Struct({ width, found: ids }))
const decodeSignal = Schema.decodeUnknownOption(Schema.Struct({ token: FrameToken }))
const decodeReady = Schema.decodeUnknownOption(BoundFrameReady)

function clampRect({ x, y, w, h }: Rect): Rect {
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  return { x: clamp(x), y: clamp(y), w: clamp(w), h: clamp(h) }
}

export function frameToken(data: unknown) {
  const signal = decodeSignal(data)
  return signal._tag === "Some" ? signal.value.token : undefined
}

export function frameReady(data: unknown, challenge: string) {
  const ready = decodeReady(data)
  if (ready._tag === "Some" && ready.value.token === challenge) return ready.value.receipt
}

export function fromFrame(
  event: { source: object | null; origin: string; isTrusted: boolean },
  iframe: object | null | undefined,
) {
  return iframe != null && event.source === iframe && event.isTrusted && event.origin === "null"
}

export function parseFrameMessage(data: unknown, token: string): FrameMessage | undefined {
  if (!Predicate.isObject(data) || data.token !== token) return
  const { desk } = data
  switch (desk) {
    case "ready":
    case "draft-cancel":
      return { desk }
    case "status": {
      if (!Array.isArray(data.found) || data.found.length > 200) return
      const status = decodeStatus(data)
      if (status._tag === "Some") return { desk, width: status.value.width, found: [...status.value.found] }
      return
    }
    case "draft": {
      const draft = decodeDraft(data)
      if (draft._tag === "Some") {
        const { anchor, width, view } = draft.value
        return { desk, width, anchor: { ...anchor, text: anchor.text.slice(0, 200) },
          ...clampRect(draft.value), view: clampRect(view) }
      }
      return
    }
    default:
      return
  }
}
