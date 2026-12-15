import { Schema } from "effect"
import type { HtmlAnchor, MarkColor } from "../domain/mark.ts"

export const frameBindingPath = "/frame-binding"
export const FrameToken = Schema.String.check(Schema.isPattern(/^[a-f0-9]{32}$/))
export const FrameBinding = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  round: Schema.Int.check(Schema.isGreaterThan(0)),
  path: Schema.NonEmptyString,
  token: FrameToken,
  proof: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
})
export type FrameBinding = typeof FrameBinding.Type

export const BoundFrameReady = Schema.Struct({
  desk: Schema.Literal("ready"),
  token: FrameToken,
  receipt: Schema.fromJsonString(FrameBinding),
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
