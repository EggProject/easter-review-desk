import { verifyOperationEffects } from "./operation-effects.ts"
import { orderedWrites } from "./operation-writes.ts"
import { replayRelease } from "./operation-fixtures.ts"
import { BunFileSystem } from "@effect/platform-bun"
import { DecisionDetail, DecisionResults, SessionReviews } from "@easter-review-desk/http-contract/queries/shapes"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { Submission } from "@easter-review-desk/domain-schemas/submission"
import { ArrivalOutcome } from "@easter-review-desk/http-contract/events/arrival"
import { ClosedTask, Task, WorkingTask } from "@easter-review-desk/http-contract/tasks/tasks"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openFrames } from "../events/frames.ts"
import { batchUpload } from "../reviews/batch/samples.ts"
import { base, form, json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { textItem } from "../reviews/marks/samples.ts"
import { cartSubmission, cartTargets } from "../submissions/cart.ts"
import { rows } from "../tasks/database.ts"
import { start } from "./process.ts"
import { openResponses } from "./responses.ts"
import { reviewResponses } from "./review-responses.ts"

it.effect("maps HTTP and MCP writes to the owning services and state", () => Effect.sync(verifyOperationEffects))

it.live("exercises every operation and checks ordered post-commit events on the production listener", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const request = yield* start(folder)
    const { check, proveCoverage } = yield* openResponses(request)
    const next = yield* openFrames(() => check("GET", "/api/events", 200))
    expect(yield* next).toStrictEqual({
      kind: "snapshot", state: { reviews: [], decisions: [], submissions: [], sessions: [], issues: [] },
    })
    const { decision, commentId, saveReview } = yield* reviewResponses(check, next, yield* batchUpload(folder, 1))
    const sample = yield* Effect.promise(cartSubmission)
    const submit = Effect.fnUntraced(function* (pageTitle: string) {
      const response = yield* check("POST", "/api/submissions", 200, "/api/submissions", { ...sample, pageTitle })
      const saved = Schema.decodeUnknownSync(Submission)(yield* json(response))
      expect(saved.pageTitle).toBe(pageTitle)
      expect(yield* next).toStrictEqual({ kind: "submission", submission: saved })
      return saved
    })
    const target = yield* submit("Assignment target")
    const submitted = yield* submit(sample.pageTitle)
    expect(submitted.id).not.toBe(target.id)
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM submission ORDER BY id = $1 DESC", target.id))).toStrictEqual([{ id: target.id }, { id: submitted.id }])
    const assignment = "/api/submissions/{submissionId}/assignment"
    const beforeInvalid = yield* Effect.promise(() => rows(folder, "SELECT id FROM submission ORDER BY id"))
    yield* check("POST", "/api/submissions", 400, "/api/submissions", { ...sample, issueKey: "" })
    expect(yield* Effect.promise(() => rows(folder, "SELECT id FROM submission ORDER BY id"))).toStrictEqual(beforeInvalid)
    yield* check("PATCH", assignment, 404, "/api/submissions/missing/assignment", cartTargets)
    const assigned = Schema.decodeUnknownSync(Submission)(yield* json(yield* check(
      "PATCH", assignment, 200, `/api/submissions/${target.id}/assignment`, cartTargets,
    )))
    expect(assigned).toStrictEqual({ ...target, ...cartTargets })
    expect(yield* next).toStrictEqual({ kind: "submission", submission: assigned })
    // The extension sends the trailing slash. Without it the origin check rejects the request before authorization.
    const denied = yield* check(
      "POST", "/api/submissions", 403, "/api/submissions/",
      { ...sample, sessionId: cartTargets.sessionId, issueKey: "outside" },
      { origin: `chrome-extension://${"a".repeat(32)}` },
    )
    expect(denied.headers.get("cache-control")).toBe("no-store")
    expect(yield* Effect.promise(() => rows(folder, "SELECT id, issue_key, session_id FROM submission ORDER BY id = $1 DESC", target.id))).toStrictEqual([
      { id: assigned.id, issue_key: cartTargets.issueKey, session_id: cartTargets.sessionId },
      { id: submitted.id, issue_key: null, session_id: null },
    ])

    const reviewId = yield* saveReview(form({ ...base, kind: "video", src: "clip.mp4" }, ["clip.mp4", new Blob(["clip"])]))
    const video = Schema.decodeUnknownSync(SnapshotResponse)(yield* json(yield* check(
      "GET", "/api/reviews/{reviewId}", 200, `/api/reviews/${reviewId}`,
    )))
    if (video.kind !== "video") throw new Error("Expected video in the persisted snapshot")
    const media = yield* check("GET", "/api/media/{key}", 200, video.src)
    expect(yield* Effect.promise(() => media.text())).toBe("clip")
    const range = yield* check("GET", "/api/media/{key}", 206, video.src, undefined, { range: "bytes=1-2" })
    expect(range.headers.get("content-range")).toBe("bytes 1-2/4")
    expect(yield* Effect.promise(() => range.text())).toBe("li")
    yield* check("GET", "/api/media/{key}", 404, "/api/media/missing")
    yield* check("GET", "/api/media/{key}", 416, video.src, undefined, { range: "bytes=5-6" })

    yield* check("POST", "/api/events/arrival", 400, "/api/events/arrival", "{")
    yield* check("POST", "/api/events/arrival", 204, "/api/events/arrival", { reviewId, notified: true })
    Schema.decodeUnknownSync(ArrivalOutcome)(yield* json(yield* check(
      "GET", "/api/events/arrival/{reviewId}", 200, `/api/events/arrival/${reviewId}`,
    )))
    yield* check("GET", "/api/events/arrival/{reviewId}", 404, "/api/events/arrival/missing")

    const details = Schema.decodeUnknownSync(DecisionDetail)(yield* json(yield* check(
      "GET", "/api/decisions/{decisionId}", 200, `/api/decisions/${decision.id}`,
    )))
    expect(details.decision).toStrictEqual(decision)
    yield* check("GET", "/api/decisions/{decisionId}", 404, "/api/decisions/missing")
    const search = Schema.decodeUnknownSync(DecisionResults)(yield* json(yield* check("GET", "/api/decisions", 200)))
    expect(search.decisions).toContainEqual(expect.objectContaining({ id: decision.id }))
    yield* check("GET", "/api/decisions", 400, "/api/decisions?outcome=approved")

    const sessionId = "isolated-session"
    const isolatedReview = yield* saveReview(form({ ...textItem, sessionId }))
    yield* check("POST", "/api/sessions", 400, "/api/sessions", { id: "" })
    expect(yield* json(yield* check("POST", "/api/sessions", 200, "/api/sessions", { id: sessionId }))).toStrictEqual({ id: sessionId })
    expect(yield* json(yield* check("GET", "/api/sessions/{sessionId}", 200, `/api/sessions/${sessionId}`))).toStrictEqual({ id: sessionId })
    yield* check("GET", "/api/sessions/{sessionId}", 404, "/api/sessions/missing")
    const list = (id: string) => check("GET", "/api/sessions/{sessionId}/reviews", 200, `/api/sessions/${id}/reviews`).pipe(
      Effect.flatMap(json), Effect.map(Schema.decodeUnknownSync(SessionReviews)),
    )
    expect(yield* list(sessionId)).toStrictEqual({ reviews: [{ id: isolatedReview, status: "waiting-user" }] })
    expect((yield* list(textItem.sessionId)).reviews.map(({ id }) => id)).toContain(commentId)
    expect(yield* list("missing")).toStrictEqual({ reviews: [] })

    const task = Schema.decodeUnknownSync(WorkingTask)(yield* json(yield* check("POST", "/api/tasks", 200, "/api/tasks", { reviewId })))
    yield* check("POST", "/api/tasks", 404, "/api/tasks", { reviewId: "missing" })
    const readTask = "/api/tasks/{taskId}"
    expect(Schema.decodeUnknownSync(Task)(yield* json(yield* check("GET", readTask, 200, `/api/tasks/${task.taskId}`)))).toStrictEqual(task)
    yield* check("GET", readTask, 404, "/api/tasks/missing")
    const cancel = `${readTask}/cancel`
    const cancelPath = `/api/tasks/${task.taskId}/cancel`
    expect(Schema.decodeUnknownSync(ClosedTask)(yield* json(yield* check("POST", cancel, 200, cancelPath))).status).toBe("cancelled")
    yield* check("POST", cancel, 409, cancelPath)
    yield* check("POST", cancel, 404, "/api/tasks/missing/cancel")
    proveCoverage()
  })).pipe(Effect.provide(BunFileSystem.layer)))

it.live("replays the v0.61.0 requests and checks stored results after all migrations", () =>
  Effect.scoped(replayRelease).pipe(Effect.provide(BunFileSystem.layer)))

it.live.each([{ rollback: true }, { rollback: false }])(
  "orders dependent writes before publication while another review commits, rollback=$rollback",
  ({ rollback }) => orderedWrites(rollback),
)
