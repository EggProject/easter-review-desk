import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiError, HttpApiGroup } from "effect/http-api"
import { RangeFileResponse, RangeNotSatisfiableResponse, WholeFileResponse } from "./responses.ts"

export const mediaPrefix = "/api/media/"
export const mediaRoutes = Object.freeze({
  read: `${mediaPrefix}:key`,
} as const)

export const MediaGroup = HttpApiGroup.make("media")
  .add(
    HttpApiEndpoint.get("read", mediaRoutes.read, {
      params: Schema.Struct({ key: Schema.NonEmptyString }),
      headers: { range: Schema.optional(Schema.String) },
      success: [WholeFileResponse, RangeFileResponse],
      error: [RangeNotSatisfiableResponse, HttpApiError.NotFound],
    }),
  )
