import { Schema } from "effect"
import { envelope, messageId } from "./envelope.ts"

export const captureRequest = envelope(
  Schema.Struct({
    reviewDesk: Schema.Literals(["hello", "capture"]),
    id: messageId,
  }),
)

export type CaptureRequest = typeof captureRequest.Type
