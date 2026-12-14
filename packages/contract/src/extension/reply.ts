import { Schema } from "effect"
import { envelope, messageId } from "./envelope.ts"

const ready = Schema.Struct({
  reviewDesk: Schema.Literal("ready"),
  id: messageId,
  version: Schema.String,
})

const refused = Schema.Struct({
  reviewDesk: Schema.Literal("refused"),
  id: messageId,
})

const captured = Schema.Struct({
  reviewDesk: Schema.Literal("captured"),
  id: messageId,
  dataUrl: Schema.String.pipe(Schema.check(Schema.isStartingWith("data:image/png;base64,"))),
})

const captureFailed = Schema.Struct({
  reviewDesk: Schema.Literal("capture-failed"),
  id: messageId,
  error: Schema.String,
})

export const captureReply = Schema.Union([
  envelope(ready),
  envelope(refused),
  envelope(captured),
  envelope(captureFailed),
])

export type CaptureReply = typeof captureReply.Type
