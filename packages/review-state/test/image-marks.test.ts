import { afterEach, expect, it } from "@effect/vitest"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { vi } from "vitest"
import { saveImageMark } from "../src/components/review/image/image-mark-request.ts"
import { deleteReviewMark, editReviewMark, saveReviewMark } from "../src/components/review/image/review-mark-api.ts"
import { failureOf } from "../src/lib/response-error.ts"

const mark = {
  author: "user", note: "Check spacing", x: 0.125, y: 0.5, w: 0.5, h: 0.25, sideId: "a", width: 720,
} as const
const request: SaveMarkRequest = { kind: "single", ...mark }
const saved: Marker = { ...mark, id: "m#3", n: 1 }
const headers = { "content-type": "application/json" }

afterEach(() => {
  vi.restoreAllMocks()
})

it.each([saveImageMark, saveReviewMark])("saves a rectangle on the encoded review path with %s", async save => {
  const send = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(saved))
  await expect(save("a/b", request)).resolves.toEqual(saved)
  expect(send).toHaveBeenCalledExactlyOnceWith("/api/reviews/a%2Fb/markers", {
    method: "POST", headers, body: JSON.stringify(request),
  })
})

it("encodes each identifier separately and sends a body only when editing", async () => {
  const change = { note: "Changed" }
  const edited = { ...saved, ...change }
  const send = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json(edited))
    .mockResolvedValueOnce(Response.json(edited))
  await expect(editReviewMark("a/b", saved.id, change)).resolves.toEqual(edited)
  await expect(deleteReviewMark("a/b", saved.id)).resolves.toEqual(edited)
  const path = "/api/reviews/a%2Fb/markers/m%233"
  expect(send.mock.calls).toEqual([
    [path, { method: "PATCH", headers, body: JSON.stringify(change) }],
    [path, { method: "DELETE", headers }],
  ])
})

it("distinguishes malformed markers from a refused request without exposing response text", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ ...saved, x: -0.5 }))
    .mockResolvedValueOnce(new Response("private response", { status: 409 }))
  expect(await saveImageMark("a", request).catch(failureOf)).toEqual({ _tag: "InvalidResponse" })
  expect(await deleteReviewMark("a", saved.id).catch(failureOf)).toEqual({ _tag: "RequestFailed", status: 409 })
})
