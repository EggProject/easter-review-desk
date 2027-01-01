import { createHash } from "node:crypto"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { form, json, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { expect, it } from "@effect/vitest"
import { Effect, Exit, Schema, Scope } from "effect"
import { transport } from "../../src/runtime/serve.ts"
import { openFrames } from "../events/frames.ts"
import { rows } from "../tasks/database.ts"
import { entry } from "./bundled-entry.ts"
import { openDeskProcess } from "./process.ts"
import { holdUpload, openReader, video } from "./transfers.ts"

const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

it.live("keeps the other upload, recording and event stream live after each disconnect", () =>
  Effect.scoped(Effect.gen(function* () {
    expect(transport.idleTimeout).toBe(0)
    const folder = yield* tempFolder
    const temporaryFolder = yield* tempFolder
    const { request, url, credentials } = yield* openDeskProcess(folder, entry, [], undefined, temporaryFolder)
    const firstFeed = yield* openReader(yield* request("/api/events"))
    expect((yield* Effect.promise(() => firstFeed.read())).done).toBe(false)
    const next = yield* openFrames(request)
    expect(yield* next).toMatchObject({ kind: "snapshot", state: { reviews: [] } })

    const interrupted = yield* holdUpload(url, credentials.deskCookie, temporaryFolder)
    const pending = yield* interrupted.entries
    expect(pending).toHaveLength(1)
    const bytes = Buffer.alloc(4_999_999, 43)
    const saved = yield* upload(request, form(video, [video.src, new Blob([bytes])]), "second upload")
    expect(yield* next).toMatchObject({ kind: "review", review: { id: saved.reviewId } })
    expect(yield* interrupted.entries).toEqual(pending)
    yield* interrupted.disconnect
    expect(yield* interrupted.closed).toBe(true)
    expect(yield* interrupted.entries).toEqual([])
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM review_identity"))).toEqual([{ id: saved.reviewId }])
    const review = Schema.decodeUnknownSync(SnapshotResponse)(yield* json(yield* request("/api/reviews/" + saved.reviewId)))
    if (review.kind !== "video") throw new Error("Missing recording")

    const first = yield* openReader(yield* request(review.src))
    const prefix = yield* Effect.promise(() => first.read())
    if (prefix.done) throw new Error("Missing recording prefix")
    expect(prefix.value.length).toBeGreaterThan(0)
    expect(prefix.value.length).toBeLessThan(bytes.length)
    const second = yield* request(review.src)
    expect(second.status).toBe(200)
    yield* Effect.promise(() => first.cancel())
    expect((yield* Effect.promise(() => first.read())).done).toBe(true)
    expect(hash(prefix.value)).toBe(hash(bytes.subarray(0, prefix.value.length)))
    const complete = new Uint8Array(yield* Effect.promise(() => second.arrayBuffer()))
    expect(complete.length).toBe(bytes.length)
    expect(hash(complete)).toBe(hash(bytes))

    yield* Effect.promise(() => firstFeed.cancel())
    const following = yield* upload(request, form(video, [video.src, new Blob(["clip"])]), "after a subscriber left")
    expect(yield* next).toMatchObject({ kind: "review", review: { id: following.reviewId } })
    expect((yield* Effect.promise(() => firstFeed.read())).done).toBe(true)
    expect(yield* interrupted.entries).toEqual([])
  })))

it.live("stops a production process with a partially received upload and a subscriber still connected", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const temporaryFolder = yield* tempFolder
    const server = yield* Effect.acquireRelease(Scope.make(), (scope, exit) => Scope.close(scope, exit))
    const { request, url, credentials, child } = yield* Scope.provide(server)(
      openDeskProcess(folder, entry, [], undefined, temporaryFolder),
    )
    const subscriber = yield* openReader(yield* request("/api/events"))
    expect((yield* Effect.promise(() => subscriber.read())).done).toBe(false)
    const interrupted = yield* holdUpload(url, credentials.deskCookie, temporaryFolder)
    expect(yield* interrupted.entries).toHaveLength(1)
    yield* Scope.close(server, Exit.void)
    // Effect reserves 130 for external interruption after scoped teardown.
    expect(child.exitCode).toBe(130)
    expect(yield* interrupted.closed).toBe(true)
    expect((yield* Effect.promise(() => subscriber.read())).done).toBe(true)
    expect(yield* interrupted.entries).toEqual([])
  })))
