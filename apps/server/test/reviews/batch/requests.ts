import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import type { BatchResultRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { json } from "../intake/requests.ts"
import type { webBatch } from "./http.ts"

export type BatchRequest = Effect.Success<ReturnType<typeof webBatch>>

export const send = (request: BatchRequest, method: string, path: string, payload?: unknown) =>
  request(`/api/reviews/${path}`, {
    method,
    ...(payload === undefined ? {} : {
      headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    }),
  })

export const patchFrame = Effect.fnUntraced(function* (
  request: BatchRequest, reviewId: string, frameId: string, payload: BatchResultRequest,
) {
  const response = yield* send(request, "PATCH", `${reviewId}/frames/${frameId}`, payload)
  const body = yield* json(response)
  expect(response.status, `${frameId} to ${payload.verdict}: ${JSON.stringify(body)}`).toBe(200)
  return Schema.decodeUnknownSync(Frame)(body)
})

export const decodeDecision = Effect.fnUntraced(function* (response: Response) {
  const body = yield* json(response)
  expect(response.status, JSON.stringify(body)).toBe(200)
  return Schema.decodeUnknownSync(Decision)(body)
})
