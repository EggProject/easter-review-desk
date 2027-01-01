import { storage } from "../../src/settings.ts"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber, FileSystem, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { form, textItem, upload, uploadHeaders } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { image, imageBytes, imageSide } from "../reviews/marks/samples.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { openFrames } from "./frames.ts"
import { makeEventHttp } from "./http.ts"

const decodeIdentities = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ id: Schema.String })))
const decodeReviewIds = Schema.decodeUnknownSync(Schema.Array(Schema.Struct({ reviewId: Schema.String })))

const pictureBody = (title: string) => Effect.gen(function* () {
  const picture = new Blob([Uint8Array.from(yield* imageBytes)], { type: "image/png" })
  const { question, sessionId, issueKey, page, tags } = textItem
  return form({ title, question, sessionId, issueKey, page, tags, kind: "single", sides: [imageSide] },
    [image.path, picture])
})

it.effect("withdraws an upload at the finalization boundary without a receipt or event and keeps committed work", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const sql = yield* SqlClient.SqlClient
    const media = join(folder, storage.media)
    const picture = Buffer.from(yield* imageBytes)
    const started = yield* Deferred.make<undefined>()
    const released = yield* Deferred.make<undefined>()
    let armed = false
    const finalizer = MediaFinalizer.of({
      finalize: (staged, destination) => {
        if (!armed) return fs.rename(staged, destination)
        armed = false
        return fs.rename(staged, destination).pipe(
          Effect.andThen(Deferred.succeed(started, undefined)),
          Effect.andThen(Deferred.await(released)),
        )
      },
    })
    const disconnected = Promise.withResolvers<undefined>()
    const answered = yield* Deferred.make<undefined>()
    const answers: Array<number> = []
    let watched = false
    const { request } = yield* makeEventHttp((incoming, _arrival, forward) => {
      if (!watched || incoming.method !== "POST") return
      watched = false
      // Observe the completed abort dispatch, including the HTTP handler's
      // listener, before the held rename may return.
      incoming.signal.addEventListener("abort", () => { disconnected.resolve(undefined) }, { once: true })
      return Effect.uninterruptible(
        Effect.promise(() => forward(incoming)).pipe(
          Effect.tap((response) => Effect.sync(() => { answers.push(response.status) })),
          Effect.ensuring(Deferred.succeed(answered, undefined)),
        ),
      )
    }).pipe(Effect.provideService(MediaFinalizer, finalizer))
    const next = yield* openFrames(request)
    expect((yield* next).kind, "opening snapshot").toBe("snapshot")

    const committed = yield* upload(request, yield* pictureBody("Committed upload"), "committed upload")
    expect(yield* next, "event of the committed upload").toMatchObject({ kind: "review", review: { id: committed.reviewId } })
    const committedDirectories = (yield* fs.readDirectory(media)).sort()
    expect(committedDirectories, "one stored directory").toHaveLength(1)
    const committedDirectory = committedDirectories[0]
    if (committedDirectory === undefined) return yield* Effect.die(new Error("Missing stored media directory"))
    const committedPath = join(media, committedDirectory, storage.singleFile)
    expect(Buffer.from(yield* fs.readFile(committedPath)).equals(picture), "committed file").toBe(true)

    armed = true
    watched = true
    const sending = yield* Effect.forkChild(request("/api/reviews/", {
      method: "POST", headers: uploadHeaders, body: yield* pictureBody("Withdrawn upload"),
    }))
    yield* Deferred.await(started)
    yield* Fiber.interrupt(sending)
    yield* Effect.promise(() => disconnected.promise)
    yield* Deferred.succeed(released, undefined)
    yield* Deferred.await(answered)

    expect(answers.filter((status) => status === 200), "no successful receipt").toStrictEqual([])
    expect(decodeIdentities(yield* sql`SELECT id FROM review_identity ORDER BY id`), "only the committed item")
      .toStrictEqual([{ id: committed.reviewId }])
    expect(decodeReviewIds(yield* sql`SELECT review_id AS "reviewId" FROM review_round ORDER BY n`), "rolled back round")
      .toStrictEqual([{ reviewId: committed.reviewId }])
    expect(decodeReviewIds(yield* sql`SELECT review_id AS "reviewId" FROM review_intake ORDER BY n`), "rolled back intake")
      .toStrictEqual([{ reviewId: committed.reviewId }])
    expect((yield* fs.readDirectory(media)).sort(), "fresh files cleaned, committed files kept")
      .toStrictEqual(committedDirectories)
    expect(Buffer.from(yield* fs.readFile(committedPath)).equals(picture), "committed file stays").toBe(true)

    const following = yield* upload(request, form({ ...textItem, title: "Following upload" }), "following upload")
    expect(yield* next, "only the following upload is published")
      .toMatchObject({ kind: "review", review: { id: following.reviewId } })
    expect(decodeIdentities(yield* sql`SELECT id FROM review_identity ORDER BY id`).map(({ id }) => id).sort())
      .toStrictEqual([committed.reviewId, following.reviewId].sort())
  })))

it.effect("keeps the result and event of a write that committed before the requester withdrew", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const sql = yield* SqlClient.SqlClient
    const media = join(folder, storage.media)
    const picture = Buffer.from(yield* imageBytes)
    const committed = yield* Deferred.make<undefined>()
    const released = yield* Deferred.make<undefined>()
    const answered = yield* Deferred.make<undefined>()
    const answers: Array<number> = []
    let watched = false
    const { request } = yield* makeEventHttp((incoming, _arrival, forward) => {
      if (!watched || incoming.method !== "POST") return
      watched = false
      return Effect.uninterruptible(Effect.gen(function* () {
        const response = yield* Effect.promise(() => forward(incoming))
        answers.push(response.status)
        yield* Deferred.succeed(committed, undefined)
        yield* Deferred.await(released)
        return response
      }).pipe(Effect.ensuring(Deferred.succeed(answered, undefined))))
    })
    const next = yield* openFrames(request)
    expect((yield* next).kind, "opening snapshot").toBe("snapshot")

    watched = true
    const sending = yield* Effect.forkChild(request("/api/reviews/", {
      method: "POST", headers: uploadHeaders, body: yield* pictureBody("Late withdrawal"),
    }))
    yield* Deferred.await(committed)
    yield* Fiber.interrupt(sending)
    yield* Deferred.succeed(released, undefined)
    yield* Deferred.await(answered)

    expect(answers, "the server finished the write").toStrictEqual([200])
    expect(yield* next, "the committed event stays").toMatchObject({ kind: "review", review: { title: "Late withdrawal" } })
    expect(decodeIdentities(yield* sql`SELECT id FROM review_identity ORDER BY id`), "the committed item stays").toHaveLength(1)
    const directories = (yield* fs.readDirectory(media)).sort()
    expect(directories, "the committed files stay").toHaveLength(1)
    const directory = directories[0]
    if (directory === undefined) return yield* Effect.die(new Error("Missing stored media directory"))
    expect(Buffer.from(yield* fs.readFile(join(media, directory, storage.singleFile))).equals(picture), "committed bytes stay")
      .toBe(true)
  })))

it.effect("does not delete the destination when committing a new media directory fails", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const sql = yield* SqlClient.SqlClient
    const media = join(folder, storage.media)
    const occupied = MediaFinalizer.of({
      finalize: (staged, destination) => Effect.gen(function* () {
        yield* fs.makeDirectory(destination)
        yield* fs.writeFileString(join(destination, "prior"), "existing data")
        yield* fs.rename(staged, destination)
      }),
    })
    const { request } = yield* makeEventHttp().pipe(Effect.provideService(MediaFinalizer, occupied))
    const response = yield* request("/api/reviews/", {
      method: "POST", headers: uploadHeaders, body: yield* pictureBody("Cannot replace existing files"),
    })
    expect(response.status).toBe(500)
    expect(yield* sql`SELECT id FROM review_identity`).toEqual([])
    const directories = yield* fs.readDirectory(media)
    expect(directories).toHaveLength(1)
    const [existing] = directories
    if (!existing) throw new Error("Missing existing directory")
    expect(yield* fs.readFileString(join(media, existing, "prior"))).toBe("existing data")
  })))
