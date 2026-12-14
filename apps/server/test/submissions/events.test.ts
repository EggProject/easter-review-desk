import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect, Fiber, FileSystem, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { storeLayer } from "../../src/storage/store.ts"
import { listSubmissions, readSubmission } from "../../src/submissions/read.ts"
import { openFrames } from "../events/frames.ts"
import { cartSubmission, cartTargets } from "./cart.ts"
import { openSubmissionHttp } from "./http.ts"
import { savedRecord, write } from "./requests.ts"
import { inSubmissionStore } from "./store.ts"

it.effect("streams committed creation and assignment in order and emits no events for refusals", () =>
  inSubmissionStore((folder) => Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const fs = yield* FileSystem.FileSystem
    const { request } = yield* openSubmissionHttp(folder)
    const next = yield* openFrames(request)
    expect((yield* next).kind).toBe("snapshot")
    const observer = yield* Layer.build(storeLayer(folder))

    const sample = yield* Effect.promise(cartSubmission)
    const posting = yield* Effect.forkScoped(write(request, "POST", "", sample))
    const creation = yield* next
    if (creation.kind !== "submission") throw new Error("Missing submission event")
    expect(yield* readSubmission(creation.submission.id).pipe(Effect.provideContext(observer)))
      .toStrictEqual(creation.submission)
    const saved = yield* savedRecord(yield* Fiber.join(posting))
    expect(creation.submission).toStrictEqual(saved)
    expect(yield* listSubmissions()).toStrictEqual([saved])
    const path = `${saved.id}/assignment`
    expect((yield* write(request, "PATCH", path, {})).status).toBe(400)
    expect(yield* readSubmission(saved.id)).toStrictEqual(saved)

    const beforeRows = yield* sql`SELECT * FROM submission`
    const mediaFolder = join(folder, "media")
    const beforeMedia = (yield* fs.readDirectory(mediaFolder, { recursive: true })).sort()
    expect((yield* write(request, "POST", "", {
      ...sample,
      marks: sample.marks.map((mark, index) => index === 1 ? { ...mark, picture: { ...mark.picture, src: "" } } : mark),
    })).status).toBe(400)
    expect((yield* write(request, "POST", "", { ...sample, marks: [{ note: "Missing picture" }] })).status).toBe(400)
    expect(yield* sql`SELECT * FROM submission`).toStrictEqual(beforeRows)
    expect((yield* fs.readDirectory(mediaFolder, { recursive: true })).sort()).toStrictEqual(beforeMedia)
    expect((yield* fs.readDirectory(folder)).some((name) => name.startsWith(".submission-"))).toBe(false)

    const patching = yield* Effect.forkScoped(write(request, "PATCH", path, cartTargets))
    const assignment = yield* next
    if (assignment.kind !== "submission") throw new Error("Missing assignment event")
    expect(yield* readSubmission(assignment.submission.id).pipe(Effect.provideContext(observer)))
      .toStrictEqual(assignment.submission)
    const assigned = yield* savedRecord(yield* Fiber.join(patching))
    expect(assigned).toStrictEqual({ ...saved, ...cartTargets })
    expect(assignment.submission).toStrictEqual(assigned)
    expect(yield* listSubmissions(cartTargets)).toStrictEqual([assigned])
    expect((yield* write(request, "PATCH", path, cartTargets)).status).toBe(409)
    expect((yield* write(request, "PATCH", path, { issueKey: "OTHER" })).status).toBe(409)
    expect((yield* write(request, "PATCH", "missing/assignment", cartTargets)).status).toBe(404)
    expect(yield* readSubmission(saved.id)).toStrictEqual(assigned)

    // The next successful write bounds the observation without a timer.
    const sentinel = yield* savedRecord(yield* write(request, "POST", "", sample))
    expect(yield* next).toStrictEqual({ kind: "submission", submission: sentinel })
  })))
