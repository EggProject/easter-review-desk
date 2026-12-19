import { MarkColor } from "@easter-review-desk-mcp/contract/domain/mark"
import { MARK_ID_LIMIT, MARK_SELECTOR_LIMIT, MARK_TEXT_LIMIT } from "@easter-review-desk-mcp/contract/extension/mark-limits"
import { Schema } from "effect"

export const livePanelPort = "live-panel"
export const defaultMarkColor: MarkColor = "blue"

export const liveMessageId = Schema.String.pipe(Schema.check(Schema.isMaxLength(MARK_ID_LIMIT)))
const fraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }))

export const liveMark = Schema.Struct({
  id: liveMessageId,
  kind: Schema.Literals(["element", "area"]),
  selector: Schema.String.pipe(Schema.check(Schema.isMaxLength(MARK_SELECTOR_LIMIT))),
  text: Schema.String.pipe(Schema.check(Schema.isMaxLength(MARK_TEXT_LIMIT))),
  x: fraction,
  y: fraction,
  w: fraction,
  h: fraction,
})

export type LiveMark = typeof liveMark.Type

export const pageMessage = Schema.Union([
  Schema.Struct({ live: Schema.Literal("mark"), mark: liveMark }),
])

export type PageMessage = typeof pageMessage.Type

export const panelMessage = Schema.Union([
  Schema.Struct({ live: Schema.Literal("mode"), picking: Schema.Boolean }),
  Schema.Struct({ live: Schema.Literal("accepted"), id: liveMessageId }),
  Schema.Struct({ live: Schema.Literal("color"), id: liveMessageId, color: MarkColor }),
  Schema.Struct({ live: Schema.Literal("discarded"), id: liveMessageId }),
])

export type PanelMessage = typeof panelMessage.Type

export const captureRequest = Schema.Struct({
  live: Schema.Literal("capture"),
  id: liveMessageId,
  tabId: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
})

export type CaptureRequest = typeof captureRequest.Type

export const captureReply = Schema.Union([
  Schema.Struct({
    live: Schema.Literal("captured"),
    id: liveMessageId,
    dataUrl: Schema.String.pipe(Schema.check(Schema.isStartingWith("data:image/png;base64,"))),
  }),
  Schema.Struct({
    live: Schema.Literal("refused"),
    id: liveMessageId,
    reason: Schema.Literals(["restricted", "inactive", "panel"]),
  }),
  Schema.Struct({
    live: Schema.Literal("failed"),
    id: liveMessageId,
    reason: Schema.Literals(["tab", "capture"]),
  }),
])

export type CaptureReply = typeof captureReply.Type

export const decodePageMessage = Schema.decodeUnknownEffect(pageMessage)
export const decodePanelMessage = Schema.decodeUnknownEffect(panelMessage)
export const decodeCaptureRequest = Schema.decodeUnknownEffect(captureRequest)
export const decodeCaptureReply = Schema.decodeUnknownEffect(captureReply)
