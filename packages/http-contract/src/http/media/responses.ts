import { Schema } from "effect"
import { HttpApiSchema } from "effect/http-api"

export const BinaryContentType = "application/octet-stream"

export const WholeFileResponse = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: BinaryContentType }))
export type WholeFileResponse = typeof WholeFileResponse.Type

export const RangeFileResponse = HttpApiSchema.WithHeaders(
  Schema.Uint8Array.pipe(
    HttpApiSchema.asUint8Array({ contentType: BinaryContentType }),
    HttpApiSchema.status(206),
  ),
  { "content-range": Schema.String },
)
export type RangeFileResponse = typeof RangeFileResponse.Type

export class RangeNotSatisfiable extends Schema.TaggedError<RangeNotSatisfiable>()("RangeNotSatisfiable", {
  size: Schema.Number,
}) {}

export const RangeNotSatisfiableResponse = RangeNotSatisfiable.pipe(HttpApiSchema.status(416))
