import { createHash } from "node:crypto"
import type { Submission } from "@easter-review-desk-mcp/contract/domain/submission"
import { expect } from "@effect/vitest"
import { Effect } from "effect"
import type { openSubmissionHttp } from "./http.ts"

export const expectPictures = Effect.fnUntraced(function* (
  request: Effect.Success<ReturnType<typeof openSubmissionHttp>>["request"],
  stored: Submission["marks"],
  expected: Submission["marks"],
) {
  const actual = yield* Effect.forEach(stored, ({ picture: { src, ...picture }, note }) => Effect.gen(function* () {
    const response = yield* request(src)
    expect(response.status).toBe(200)
    const bytes = yield* Effect.promise(() => response.arrayBuffer())
    return { picture, note, hash: createHash("sha256").update(Buffer.from(bytes)).digest("hex") }
  }))
  expect(actual).toStrictEqual(expected.map(({ picture: { src, ...picture }, note }) => ({
    picture, note, hash: createHash("sha256").update(Buffer.from(src.split(",")[1] ?? "", "base64")).digest("hex"),
  })))
})
