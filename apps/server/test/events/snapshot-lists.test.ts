import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { inBatchStore } from "../reviews/batch/store.ts"
import { decide, form, textItem, upload } from "../reviews/intake/requests.ts"
import { cartSubmission } from "../submissions/cart.ts"
import { savedRecord, write } from "../submissions/requests.ts"
import { openFrames } from "./frames.ts"
import { openEventHttp } from "./http.ts"

type EventRequest = Effect.Success<typeof openEventHttp>["request"]

const firstSnapshot = Effect.fnUntraced(function* (request: EventRequest) {
  const frame = yield* Effect.scoped(Effect.flatMap(openFrames(request), (next) => next))
  if (frame.kind !== "snapshot") throw new Error(`Expected a snapshot, received ${frame.kind}`)
  return frame.state
})

const postJson = Effect.fnUntraced(function* (request: EventRequest, path: string, body: unknown) {
  const response = yield* request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  expect(response.status).toBe(200)
})

it.effect("opens an empty store with valid empty session and task lists", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const state = yield* firstSnapshot(request)
    expect(state).toStrictEqual({
      reviews: [], decisions: [], submissions: [], sessions: [], issues: [],
    })
  })))

it.effect("lists the session and task of an unassigned item with empty folder and title", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    yield* upload(request, form({
      ...textItem, sessionId: "s-w27", issueKey: "kosár árfelirat javítása",
    }), "cart item")
    const state = yield* firstSnapshot(request)
    expect(state.sessions).toStrictEqual([{ id: "s-w27", folder: "" }])
    expect(state.issues).toStrictEqual([{ key: "kosár árfelirat javítása", title: "" }])
  })))

it.effect("lists the session of an item with an empty task", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    yield* upload(request, form({ ...textItem, sessionId: "s-w27", issueKey: "" }), "item with empty task")
    const state = yield* firstSnapshot(request)
    expect(state.sessions).toStrictEqual([{ id: "s-w27", folder: "" }])
    expect(state.issues).toStrictEqual([])
  })))

it.effect("lists current identifiers from every status once in ascending order", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    yield* upload(request, form({ ...textItem, sessionId: "s-w27", issueKey: "task-b" }), "waiting user item")
    yield* upload(request, form({ ...textItem, sessionId: "s-w27", issueKey: "task-b" }), "duplicate targets")
    const waitingAgent = yield* upload(request, form({ ...textItem, sessionId: "s-w40", issueKey: "task-c" }), "waiting agent item")
    yield* decide(request, waitingAgent.reviewId, "Apply the change.")
    const decided = yield* upload(request, form({ ...textItem, sessionId: "s-also", issueKey: "task-d" }), "decided item")
    yield* postJson(request, `/api/reviews/${decided.reviewId}/decisions`, { outcome: "accepted", note: "" })
    const withdrawn = yield* upload(request, form({ ...textItem, sessionId: "s-old", issueKey: "task-a" }), "withdrawn item")
    yield* postJson(request, `/api/reviews/${withdrawn.reviewId}/withdrawal`, { reason: "Replaced." })

    const state = yield* firstSnapshot(request)
    expect(state.reviews.map(({ status }) => status).toSorted()).toStrictEqual([
      "decided", "superseded", "waiting-agent", "waiting-user", "waiting-user",
    ])
    expect(state.sessions).toStrictEqual([
      { id: "s-also", folder: "" }, { id: "s-old", folder: "" }, { id: "s-w27", folder: "" }, { id: "s-w40", folder: "" },
    ])
    expect(state.issues).toStrictEqual([
      { key: "task-a", title: "" }, { key: "task-b", title: "" }, { key: "task-c", title: "" }, { key: "task-d", title: "" },
    ])
  })))

it.effect("sorts session and task lists without regard to accents, letter case and digit runs", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const values = ["SHOP-101", "SHOP-9", "Árlista", "alma", "kosár", "Kosár", "csak", "cuki", "arlista"]
    for (const value of values) {
      yield* upload(request, form({ ...textItem, sessionId: value, issueKey: value }), `item ${value}`)
    }
    const sample = yield* Effect.promise(cartSubmission)
    // The decomposed accented submission arrives after its unaccented review, the reverse of code unit order,
    // so an accent-sensitive collator or a missing tie-break changes the order.
    yield* savedRecord(yield* write(request, "POST", "", {
      ...sample, sessionId: "A\u0301rlista", issueKey: "A\u0301rlista",
    }))
    const state = yield* firstSnapshot(request)
    const ordered = ["alma", "A\u0301rlista", "arlista", "Árlista", "cuki", "csak", "Kosár", "kosár", "SHOP-9", "SHOP-101"]
    expect(state.sessions).toStrictEqual(ordered.map((id) => ({ id, folder: "" })))
    expect(state.issues).toStrictEqual(ordered.map((key) => ({ key, title: "" })))
  })))

it.effect("excludes earlier rounds and decision-only identifiers from the lists", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const first = yield* upload(request, form({
      ...textItem, sessionId: "s-old", issueKey: "OLD-TASK",
    }), "first round")
    const decision = yield* decide(request, first.reviewId, "Accepted change.")
    yield* upload(request, form({
      ...textItem, reviewId: first.reviewId, sessionId: "s-current", issueKey: "CURRENT-TASK",
    }), "second round")

    const state = yield* firstSnapshot(request)
    expect(state.decisions).toStrictEqual([decision])
    expect(state.reviews.map(({ id, sessionId, issueKey }) => ({ id, sessionId, issueKey }))).toStrictEqual([
      { id: first.reviewId, sessionId: "s-current", issueKey: "CURRENT-TASK" },
    ])
    expect(state.sessions).toStrictEqual([{ id: "s-current", folder: "" }])
    expect(state.issues).toStrictEqual([{ key: "CURRENT-TASK", title: "" }])
  })))

it.effect("lists saved submission targets once and skips unassigned submissions", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    yield* upload(request, form({ ...textItem, sessionId: "s-shared", issueKey: "SHARED-TASK" }), "shared item")
    const sample = yield* Effect.promise(cartSubmission)
    for (const target of [
      {}, { sessionId: "s-only" }, { issueKey: "ONLY-TASK" },
      { sessionId: "s-both", issueKey: "BOTH-TASK" }, { sessionId: "s-shared", issueKey: "SHARED-TASK" },
    ]) {
      yield* savedRecord(yield* write(request, "POST", "", { ...sample, ...target }))
    }

    const state = yield* firstSnapshot(request)
    expect(state.sessions).toStrictEqual([
      { id: "s-both", folder: "" }, { id: "s-only", folder: "" }, { id: "s-shared", folder: "" },
    ])
    expect(state.issues).toStrictEqual([
      { key: "BOTH-TASK", title: "" }, { key: "ONLY-TASK", title: "" }, { key: "SHARED-TASK", title: "" },
    ])
  })))

it.effect("replaces reassigned targets in the snapshot and preserves the other records and their order", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const item = yield* upload(request, form({ ...textItem, sessionId: "s-known", issueKey: "KNOWN-TASK" }), "known item")
    const other = yield* upload(request, form({ ...textItem, sessionId: "s-other", issueKey: "OTHER-TASK" }), "other item")
    const decision = yield* decide(request, item.reviewId, "Keep the current wording.")
    yield* TestClock.adjust(1)
    const latestDecision = yield* decide(request, other.reviewId, "Use the updated wording.")
    const sample = yield* Effect.promise(cartSubmission)
    const created = yield* savedRecord(yield* write(request, "POST", "", {
      ...sample, sessionId: "s-assigned", issueKey: "ASSIGNED-TASK",
    }))
    const unassigned = yield* savedRecord(yield* write(request, "POST", "", sample))

    const before = yield* firstSnapshot(request)
    expect(before.reviews.map(({ id }) => id)).toStrictEqual([item.reviewId, other.reviewId].toSorted())
    expect(before.decisions).toStrictEqual([latestDecision, decision])
    expect(before.submissions.map(({ id }) => id)).toStrictEqual([created.id, unassigned.id].toSorted())
    expect(before.submissions).toContainEqual(created)
    expect(before.submissions).toContainEqual(unassigned)
    expect(before.sessions).toStrictEqual([
      { id: "s-assigned", folder: "" }, { id: "s-known", folder: "" }, { id: "s-other", folder: "" },
    ])
    expect(before.issues).toStrictEqual([
      { key: "ASSIGNED-TASK", title: "" }, { key: "KNOWN-TASK", title: "" }, { key: "OTHER-TASK", title: "" },
    ])

    const target = { sessionId: "s-reassigned", issueKey: "REASSIGNED-TASK" }
    const updated = yield* savedRecord(yield* write(request, "PATCH", `${created.id}/assignment`, target))
    const after = yield* firstSnapshot(request)
    expect(after).toStrictEqual({
      ...before,
      submissions: before.submissions.map((submission) => submission.id === created.id ? { ...created, ...target } : submission),
      sessions: [{ id: "s-known", folder: "" }, { id: "s-other", folder: "" }, { id: target.sessionId, folder: "" }],
      issues: [{ key: "KNOWN-TASK", title: "" }, { key: "OTHER-TASK", title: "" }, { key: target.issueKey, title: "" }],
    })
    expect(updated).toStrictEqual({ ...created, ...target })
  })))
