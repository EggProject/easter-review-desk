import { Schema } from "effect"
import type { HtmlAnchor, MarkColor } from "../domain/mark.ts"

export const frameBindingPath = "/frame-binding"
// A ZIP member name is at most 65535 bytes and a JSON escape takes up to 6 code units;
// 256 further bytes cover the UUID review, the round, the token, the proof and the keys.
export const frameReceiptLimit = 0xffff * 6 + 256
export const FrameToken = Schema.String.check(Schema.isPattern(/^[a-f0-9]{32}$/))
export const FrameBinding = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  round: Schema.Int.check(Schema.isGreaterThan(0)),
  path: Schema.NonEmptyString,
  token: FrameToken,
  proof: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
})
export type FrameBinding = typeof FrameBinding.Type

// The size check runs before the JSON parser sees the receipt.
const FrameReceipt = Schema.String.check(Schema.isMaxLength(frameReceiptLimit)).pipe(
  Schema.decodeTo(Schema.fromJsonString(FrameBinding)),
)
export const BoundFrameReady = Schema.Struct({
  desk: Schema.Literal("ready"),
  token: FrameToken,
  receipt: FrameReceipt,
})
export type FrameProbe = { desk: "frame-probe"; challenge: string }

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
