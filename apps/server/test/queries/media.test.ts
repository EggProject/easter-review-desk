import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { MarkerResponse, SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { expect, it } from "@effect/vitest"
import { DateTime, Effect, Schema } from "effect"
import { inBatchStore } from "../reviews/batch/store.ts"
import { picture } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { form, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { openQueryHttp } from "./http.ts"
import { at, textItem } from "./sample.ts"
import { readJson } from "./seed.ts"

it.effect("returns the stored image measurements and captured marker with the exact decision on an image review", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const path = "card.png"
    const { reviewId } = yield* upload(request, form({
      ...textItem, kind: "single",
      sides: [{ id: "a", label: "Preview", images: [{ path, width: 390, commit: "original" }] }],
    }, [path, new Blob([yield* picture(390, 40)], { type: "image/png" })]), "single image")
    const send = (resource: string, value: unknown) => request(`/api/reviews/${reviewId}/${resource}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(value),
    }, DateTime.toEpochMillis(DateTime.makeUnsafe(at)))
    const savedMark = yield* send("markers", {
      kind: "single", author: "user", sideId: "a", width: 390, x: 0, y: 0, w: 0.5, h: 0.5, note: "Keep the spacing.",
    })
    const markBody = yield* readJson(savedMark)
    expect(savedMark.status, `saved image mark: ${JSON.stringify(markBody)}`).toBe(200)
    const marker = Schema.decodeUnknownSync(MarkerResponse)(markBody)
    expect(marker.picture).toMatchObject({ width: 195, height: 12 })
    expect(marker.picture?.src).toMatch(/^\/api\/media\//)
    const savedDecision = yield* send("decisions", { outcome: "accepted", note: "Keep this crop." })
    expect(savedDecision.status, "saved image decision").toBe(200)
    const decision = Schema.decodeUnknownSync(Decision)(yield* readJson(savedDecision))

    const snapshot = yield* request(`/api/reviews/${reviewId}`)
    expect(snapshot.status, reviewId).toBe(200)
    const review = Schema.decodeUnknownSync(SnapshotResponse)(yield* readJson(snapshot))
    expect(review.status, reviewId).toBe("decided")
    expect(review.decision, reviewId).toStrictEqual(decision)
    expect(review.markers, reviewId).toStrictEqual([marker])
    if (review.kind !== "single") throw new Error(`Unexpected kind for ${reviewId}: ${review.kind}`)
    expect(review.sides, reviewId).toMatchObject([{ id: "a", label: "Preview", shots: [{
      width: 390, measuredWidth: 390, height: 24, commit: "original",
    }] }])
    expect(review.sides[0].shots[0]?.src, reviewId).toMatch(/^\/api\/media\//)
  })))
