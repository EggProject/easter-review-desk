import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { SqlClient } from "effect/sql"
import { decide, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openFrames } from "./frames.ts"
import { makeEventHttp, openEventHttp } from "./http.ts"
import { withSnapshotBoundary } from "./snapshot-boundary.ts"

it.effect("starts SSE with the full saved snapshot and the expected review and decision IDs", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const waiting = yield* upload(request, form({ ...textItem, title: "Waiting item" }), "waiting item")
    const closed = yield* upload(request, form({ ...textItem, title: "Closed item" }), "closed item")
    const decision = yield* decide(request, closed.reviewId, "Use the new wording.")
    const next = yield* openFrames(request)
    const first = yield* next

    expect(first.kind, "first SSE frame").toBe("snapshot")
    if (first.kind !== "snapshot") throw new Error(`Expected a snapshot, received ${JSON.stringify(first)}`)
    const { reviews, ...rest } = first.state
    expect(rest).toStrictEqual({
      decisions: [decision], submissions: [],
      sessions: [{ id: "review-session", folder: "" }],
      issues: [{ key: "SHOP-101", title: "" }],
    })
    expect(reviews.map(({ id }) => id)).toStrictEqual([waiting.reviewId, closed.reviewId].sort())
    expect(reviews.find(({ id }) => id === waiting.reviewId)).toMatchObject({
      ...textItem, title: "Waiting item", status: "waiting-user", comments: [], markers: [],
    })
    expect(reviews.find(({ id }) => id === closed.reviewId)).toMatchObject({
      ...textItem, title: "Closed item", status: "waiting-agent", decisionId: decision.id, comments: [], markers: [],
    })
  })))

it.effect("shows a change written during snapshot creation exactly once while the snapshot transaction is held", () =>
  inBatchStore(() => withSnapshotBoundary((boundary) => Effect.gen(function* () {
    const web = yield* Effect.provideService(makeEventHttp(), SqlClient.SqlClient, boundary.client)
    const streaming = yield* Effect.forkChild(openFrames(web.request))
    yield* boundary.snapshotStarted
    const writing = yield* Effect.forkChild(upload(web.request, form({ ...textItem, title: "During snapshot" }), "during snapshot"))
    // The upload prepares its write while the snapshot transaction is held; its transaction request proves the server received it.
    yield* boundary.nextTransactionRequested
    expect(writing.pollUnsafe()).toBeUndefined()
    yield* boundary.release
    const first = yield* Fiber.join(writing)
    const second = yield* upload(web.request, form({ ...textItem, title: "After snapshot" }), "after snapshot")
    const next = yield* Fiber.join(streaming)
    const snapshot = yield* next
    expect(snapshot.kind, "first SSE frame").toBe("snapshot")
    if (snapshot.kind !== "snapshot") throw new Error(`Expected a snapshot, received ${JSON.stringify(snapshot)}`)
    expect(snapshot.state.reviews.map(({ id }) => id)).not.toContain(first.reviewId)
    expect(yield* next, "frame 2: change written during the snapshot").toMatchObject({
      kind: "review", review: { id: first.reviewId, title: "During snapshot" },
    })
    expect(yield* next, "frame 3: following write").toMatchObject({
      kind: "review", review: { id: second.reviewId, title: "After snapshot" },
    })
  }))))

it.effect("finishes a write while the first snapshot SSE data is held before delivery to the client", () =>
  inBatchStore(() => Effect.gen(function* () {
    const snapshotArrived = yield* Deferred.make<string>()
    const delivery = yield* Deferred.make<undefined>()
    const releaseDelivery = Deferred.succeed(delivery, undefined).pipe(Effect.asVoid)
    yield* Effect.gen(function* () {
      const web = yield* makeEventHttp((request, _arrival, forward) => {
        if (request.method !== "GET" || new URL(request.url).pathname !== "/api/events") return undefined
        const deliver = Effect.gen(function* () {
          const response = yield* Effect.promise(() => forward(request))
          const body = response.body
          if (body === null) return yield* Effect.die(new Error("Missing SSE response body"))
          const reader = body.getReader()
          const first = yield* Effect.promise(() => reader.read())
          if (first.done) return yield* Effect.die(new Error("SSE response ended before the snapshot"))
          const firstBytes = first.value
          yield* Deferred.succeed(snapshotArrived, new TextDecoder().decode(firstBytes))
          yield* Deferred.await(delivery)
          const stream = new ReadableStream<Uint8Array>({
            start(controller) { controller.enqueue(firstBytes) },
            async pull(controller) {
              const next = await reader.read()
              if (next.done) controller.close()
              else controller.enqueue(next.value)
            },
            cancel(reason) { return reader.cancel(reason) },
          })
          return new Response(stream, { status: response.status, statusText: response.statusText, headers: response.headers })
        })
        return Effect.onExit(deliver, (exit) => Exit.isSuccess(exit)
          ? Effect.void
          : Deferred.succeed(snapshotArrived, "SSE probe failed before the snapshot data arrived").pipe(Effect.asVoid)
        ).pipe(Effect.ensuring(releaseDelivery))
      })
      const streaming = yield* Effect.forkChild(openFrames(web.request))
      const firstChunk = yield* Deferred.await(snapshotArrived)
      expect(firstChunk, "snapshot data received before delivery").toContain('"kind":"snapshot"')
      expect(streaming.pollUnsafe(), "delivery held before the write").toBeUndefined()
      const written = yield* upload(web.request, form({ ...textItem, title: "During held delivery" }), "during held delivery")
      expect(streaming.pollUnsafe(), "delivery held after the write").toBeUndefined()
      yield* releaseDelivery
      const next = yield* Fiber.join(streaming)
      const snapshot = yield* next
      expect(snapshot.kind, "first SSE frame").toBe("snapshot")
      if (snapshot.kind !== "snapshot") throw new Error(`Expected a snapshot, received ${JSON.stringify(snapshot)}`)
      expect(snapshot.state.reviews.map(({ id }) => id)).not.toContain(written.reviewId)
      expect(yield* next, "frame 2: review written while delivery was held").toMatchObject({
        kind: "review",
        review: { ...textItem, id: written.reviewId, title: "During held delivery", status: "waiting-user", comments: [], markers: [] },
      })
    }).pipe(Effect.ensuring(releaseDelivery))
  })))
