import { expect } from "@effect/vitest"
import { MarkerResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Schema } from "effect"
import { json } from "../intake/requests.ts"
import type { webMarks } from "./http.ts"

export type RequestMark = Effect.Success<ReturnType<typeof webMarks>>

export const send = (request: RequestMark, path: string, method: string, payload?: unknown) =>
  request(`/api/reviews/${path}`, {
    method,
    ...(payload === undefined ? {} : {
      headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    }),
  })

export const changeMark = Effect.fnUntraced(function* (
  request: RequestMark, method: "POST" | "PATCH" | "DELETE", path: string, payload?: unknown,
) {
  const response = yield* send(request, path, method, payload)
  const body = yield* json(response)
  expect(response.status, `${method} ${path}: ${JSON.stringify(body)}`).toBe(200)
  return Schema.decodeUnknownSync(MarkerResponse)(body)
})

export const getCapture = Effect.fnUntraced(function* (request: RequestMark, mark: MarkerResponse) {
  if (mark.picture === undefined) throw new Error(`Missing capture for ${mark.note}`)
  const response = yield* request(mark.picture.src)
  expect(response.status, mark.picture.src).toBe(200)
  return Buffer.from(yield* Effect.promise(() => response.arrayBuffer()))
})
