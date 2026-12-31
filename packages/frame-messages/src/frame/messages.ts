import { Schema } from "effect"
import { frameReceiptLimit } from "@easter-review-desk/domain-schemas/config"
import type { HtmlAnchor, MarkColor } from "@easter-review-desk/domain-schemas/mark"

export const htmlPrefix = "/html/"
export const htmlBundleRoute = `${htmlPrefix}:reviewId/:round/*`
export const bundlePath = (reviewId: string, round: number, member: string) =>
  htmlBundleRoute.replace(":reviewId", encodeURIComponent(reviewId))
    .replace(":round", String(round))
    .replace(/\*$/, member.split("/").map(encodeURIComponent).join("/"))

export const frameBindingPath = "/frame-binding"
export { frameReceiptLimit }
export const FrameRound = Schema.Int.check(Schema.isGreaterThan(0))
export const FrameToken = Schema.String.check(Schema.isPattern(/^[a-f0-9]{32}$/))
export const FrameBinding = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  round: FrameRound,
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
