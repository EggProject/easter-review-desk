import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { RangeFileResponse, RangeNotSatisfiableResponse, WholeFileResponse } from "./responses.ts"

export const MediaGroup = HttpApiGroup.make("media")
  .add(
    HttpApiEndpoint.get("read", "/:key", {
      params: Schema.Struct({ key: Schema.NonEmptyString }),
      headers: { range: Schema.optional(Schema.String) },
      success: [WholeFileResponse, RangeFileResponse],
      error: [RangeNotSatisfiableResponse, HttpApiError.NotFound],
    }),
  )
  .prefix("/api/media")
