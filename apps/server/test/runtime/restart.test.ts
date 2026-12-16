import { createHash } from "node:crypto"
import { DecisionDetail } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { SnapshotResponse } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { arrivalRetentionMs } from "../../src/events/arrival.ts"
import { base, decide, form, json, upload } from "../reviews/intake/requests.ts"
import { openProcess, start } from "./process.ts"

const entry = new URL("./clock-entry.ts", import.meta.url)
const originalTime = Date.UTC(2026, 0, 3, 10)
const restartTime = Date.UTC(2027, 0, 3, 10)
const note = "Keep the original recording."
const recording = "The original recording bytes."

it.live("reads the same decision and media after restarting one year later", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const saved = yield* Effect.scoped(Effect.gen(function* () {
      const schedule = Promise.withResolvers<unknown>()
      const { child, request } = yield* openProcess(folder, entry, [String(originalTime)], schedule.resolve)
      const { reviewId } = yield* upload(request, form({ ...base, kind: "video", src: "recording.mp4" }, ["recording.mp4", new Blob([recording])]), "recording")
      const decision = yield* decide(request, reviewId, note)
      expect(decision.at).toBe(new Date(originalTime).toISOString())
      const report = yield* request("/api/events/arrival", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ reviewId, notified: true }),
      })
      expect(report.status).toBe(204)
      child.send(restartTime)
      expect(yield* Effect.promise(() => schedule.promise)).toStrictEqual({
        before: [originalTime + arrivalRetentionMs], after: [], timestamp: restartTime,
      })
      const expired = yield* request(`/api/events/arrival/${reviewId}`)
      expect(expired.status).toBe(200)
      expect(yield* json(expired)).toMatchObject({ reviewId, status: "disconnected" })
      return { reviewId, decision }
    }))
    const request = yield* start(folder, entry, [String(restartTime)])
    const reread = Schema.decodeUnknownSync(SnapshotResponse)(yield* json(yield* request(`/api/reviews/${saved.reviewId}`)))
    expect(reread.id).toBe(saved.reviewId)
    if (reread.kind !== "video") throw new Error("Expected the retained video")
    const media = yield* request(reread.src)
    expect(media.status).toBe(200)
    expect(createHash("sha256").update(yield* Effect.promise(() => media.bytes())).digest("hex")).toBe(createHash("sha256").update(recording).digest("hex"))
    const { decision } = Schema.decodeUnknownSync(DecisionDetail)(yield* json(yield* request(`/api/decisions/${saved.decision.id}`)))
    expect(decision).toMatchObject({ id: saved.decision.id, reviewId: saved.reviewId, note })
    const next = yield* upload(request, form({ ...base, kind: "video", src: "new.mp4" }, ["new.mp4", new Blob([recording])]), "new recording")
    expect((yield* decide(request, next.reviewId, note)).at).toBe(new Date(restartTime).toISOString())
  })))
