import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { form, textItem, upload } from "../reviews/intake/requests.ts"
import { openFrames } from "./frames.ts"
import { openEventHttp } from "./http.ts"

const openRedirectHttp = Effect.gen(function* () {
  const { request } = yield* openEventHttp
  const redirect = (body: unknown, contentType = "application/json") => request("/api/events/redirect", {
    method: "POST",
    headers: { "content-type": contentType },
    body: JSON.stringify(body),
  })
  return { request, redirect }
})

it.effect("publishes the canonical item title and screen targets only to current SSE subscribers", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request, redirect } = yield* openRedirectHttp
    const title = "Fizetési űrlap"
    const { reviewId } = yield* upload(request, form({ ...textItem, title }), "redirect target")
    const first = yield* openFrames(request)
    const snapshot = yield* first
    expect(snapshot.kind).toBe("snapshot")
    expect((yield* redirect({ review_id: reviewId })).status).toBe(204)
    expect(yield* first).toStrictEqual({ kind: "redirect", target: { review_id: reviewId, title } })

    const later = yield* openFrames(request)
    expect(yield* later).toStrictEqual(snapshot)
    for (const screen of ["decisions", "submissions", "inbox"]) {
      const response = yield* redirect({ screen })
      expect(response.status).toBe(204)
      expect(yield* Effect.promise(() => response.text())).toBe("")
      const expected = { kind: "redirect", target: { screen } }
      expect(yield* first).toStrictEqual(expected)
      expect(yield* later).toStrictEqual(expected)
    }
  })))

it.effect("rejects invalid and missing targets without publishing a redirect", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request, redirect } = yield* openRedirectHttp
    const next = yield* openFrames(request)
    expect((yield* next).kind).toBe("snapshot")
    for (const body of [{}, { screen: "other" }, { screen: "inbox", review_id: "r-123" }, { review_id: 123 }]) {
      expect((yield* redirect(body)).status).toBe(400)
    }
    expect((yield* redirect({ screen: "inbox" }, "text/plain")).status).toBe(415)
    for (const reviewId of ["", "missing-review"]) {
      const missing = yield* redirect({ review_id: reviewId })
      expect(missing.status).toBe(404)
      expect(yield* Effect.promise(() => missing.json())).toStrictEqual({
        _tag: "ReviewNotFound", reason: "missing-review", reviewId,
      })
    }
    expect((yield* redirect({ screen: "submissions" })).status).toBe(204)
    expect(yield* next).toStrictEqual({ kind: "redirect", target: { screen: "submissions" } })
  })))
