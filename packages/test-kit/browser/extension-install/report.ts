import { Schema } from "effect"

const image = Schema.Struct({
  bytes: Schema.Int,
  width: Schema.Int,
  height: Schema.Int,
})

// What the probe page saw after it asked the extension for a capture.
export const report = Schema.Struct({
  id: Schema.NonEmptyString,
  reply: Schema.Literals(["captured", "refused", "capture-failed", "ready", "timeout"]),
  image: Schema.NullOr(image),
})

export type Report = typeof report.Type

export const decodeReport = Schema.decodeUnknownSync(Schema.fromJsonString(report))
