import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { IntakeDelivery } from "../../../src/reviews/intake/delivery.ts"
import { webIntake } from "./http.ts"
import { base, form, upload, uploadHeaders } from "./requests.ts"
import { inIntakeStore } from "./store.ts"

it.effect("requires multipart and X-Review-Desk: 1 before storing upload items or files or calling delivery", () =>
  inIntakeStore((folder) => {
    const delivered: string[] = []
    return Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const fs = yield* FileSystem.FileSystem
      const request = yield* webIntake
      const media = join(folder, "media")
      const before = (yield* fs.readDirectory(folder)).sort()
      const body = () => form({ ...base, kind: "video", src: "card.mp4" }, ["card.mp4", new Blob(["bytes"])])

      const refused: readonly (RequestInit & { label: string; status: number })[] = [
        { label: "multipart without X-Review-Desk", body: body(), headers: {}, status: 403 },
        { label: "multipart with X-Review-Desk: 0", body: body(), headers: { "x-review-desk": "0" }, status: 403 },
        {
          label: "application/json with X-Review-Desk: 1",
          body: "{}",
          headers: { ...uploadHeaders, "content-type": "application/json" },
          status: 415,
        },
      ]
      for (const { label, status, ...init } of refused) {
        const response = yield* request("/api/reviews/", { ...init, method: "POST" })
        expect(response.status, `POST /api/reviews/ with ${label}`).toBe(status)
        expect(yield* sql`SELECT id FROM review_identity`, label).toHaveLength(0)
        expect(yield* sql`SELECT review_id FROM review_intake`, label).toHaveLength(0)
        expect(yield* fs.readDirectory(media), label).toHaveLength(0)
        expect((yield* fs.readDirectory(folder)).sort(), label).toStrictEqual(before)
        expect(delivered, label).toHaveLength(0)
      }

      const { reviewId } = yield* upload(request, body(), "multipart with X-Review-Desk: 1")
      expect(yield* sql`SELECT id FROM review_identity`).toStrictEqual([{ id: reviewId }])
      expect(yield* fs.readDirectory(media)).toHaveLength(1)
      expect(delivered).toStrictEqual([reviewId])
    }).pipe(Effect.provideService(IntakeDelivery, {
      deliver: (reviewId) => Effect.sync(() => {
        delivered.push(reviewId)
        return "window"
      }),
    }))
  }))
