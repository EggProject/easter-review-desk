import { expect } from "@effect/vitest"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { UploadResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { Effect, Schema } from "effect"
import type { webIntake } from "./http.ts"

export const base = {
  sessionId: "review-session", title: "Product card", question: "Does the card fit?",
  issueKey: "SHOP-101", page: "Product card", tags: ["layout"],
} satisfies Omit<UploadMeta, "kind">

export const textItem = {
  ...base, kind: "text",
  before: { label: "Before", text: "Old text." },
  after: { label: "After", text: "New text." },
} satisfies UploadMeta

export const form = (meta: unknown, ...files: readonly (readonly [string, Blob, string?])[]) => {
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  for (const [name, blob, field = "file"] of files) body.append(field, blob, name)
  return body
}

export const json = (response: Response) => Effect.promise((): Promise<unknown> => response.json())

type Request = Effect.Success<typeof webIntake>

export const uploadHeaders = { "x-review-desk": "1" }

export const upload = Effect.fnUntraced(function* (request: Request, body: FormData, label: string) {
  const response = yield* request("/api/reviews/", { method: "POST", headers: uploadHeaders, body })
  const result = yield* json(response)
  expect(response.status, `${label}: ${JSON.stringify(result)}`).toBe(200)
  return Schema.decodeUnknownSync(UploadResponse)(result)
})

export const decide = Effect.fnUntraced(function* (request: Request, reviewId: string, note: string) {
  const response = yield* request(`/api/reviews/${reviewId}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ outcome: "accepted-with-changes", note }),
  })
  const result = yield* json(response)
  expect(response.status, JSON.stringify(result)).toBe(200)
  return Schema.decodeUnknownSync(Decision)(result)
})
