import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HttpServer } from "effect/http"
import { SqlClient } from "effect/sql"
import { readBatchDecision } from "../../../src/reviews/batch/read-decision.ts"
import { readLifecycle } from "../../../src/reviews/lifecycle/read.ts"
import { decide, form, json, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { batchServer } from "./http.ts"
import { decodeDecision, patchFrame, send } from "./requests.ts"
import { batchUpload, firstNote } from "./samples.ts"
import { openBatchStore } from "./store.ts"

const liveRequest = HttpServer.addressFormattedWith((url) =>
  Effect.succeed((path: string, init?: RequestInit) => Effect.promise(() => fetch(new URL(path, url), init))))

it.effect("allocates D-0001, D-0002 and D-0003 across ordinary and batch decisions on the same store after an HTTP server restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { ordinary, batch, stored } = yield* openBatchStore(folder, Effect.gen(function* () {
      const request = yield* liveRequest
      const first = yield* upload(request, form(textItem), "first ordinary review")
      const ordinary = yield* decide(request, first.reviewId, "First ordinary decision.")
      const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "batch between ordinary reviews")
      yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: firstNote })
      const batch = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      expect(batch.batch).toStrictEqual({ ok: 0, change: 1, notes: [{ page: "Admin page 1", width: 1280, text: firstNote }] })
      const stored = yield* readBatchDecision(batch.id)
      expect(stored).toStrictEqual({ ...batch, frames: [{ id: "frame-01", verdict: "change", note: firstNote }] })
      return { ordinary, batch, stored }
    }).pipe(Effect.provide(batchServer(folder))))

    yield* openBatchStore(folder, Effect.gen(function* () {
      const request = yield* liveRequest
      const third = yield* upload(request, form(textItem), "third ordinary review")
      const last = yield* decide(request, third.reviewId, "Third ordinary decision.")
      expect([ordinary.id, batch.id, last.id]).toStrictEqual(["D-0001", "D-0002", "D-0003"])
      expect((yield* readLifecycle(ordinary.reviewId)).decisions).toStrictEqual([ordinary])
      const state = yield* request(`/fixture/state/${batch.reviewId}`)
      expect(state.status).toBe(200)
      expect(yield* json(state)).toMatchObject({ decision: stored, decisions: [stored] })
      expect(yield* readBatchDecision(batch.id)).toStrictEqual(stored)
      const sql = yield* SqlClient.SqlClient
      expect(yield* sql`SELECT id FROM review_decision ORDER BY id`).toStrictEqual([
        { id: "D-0001" }, { id: "D-0002" }, { id: "D-0003" },
      ])
    }).pipe(Effect.provide(batchServer(folder))))
  })))
