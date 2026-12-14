import { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { openSubmissionHttp } from "./http.ts"

type Request = Effect.Success<ReturnType<typeof openSubmissionHttp>>["request"]

export const write = (request: Request, method: "POST" | "PATCH", path: string, body: unknown) =>
  request(`/api/submissions/${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })

export const savedRecord = Effect.fnUntraced(function* (response: Response) {
  expect(response.status).toBe(200)
  return yield* Schema.decodeUnknownEffect(Submission)(yield* Effect.promise(() => response.json()))
})
