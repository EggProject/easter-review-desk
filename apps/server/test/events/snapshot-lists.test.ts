import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { TestClock } from "effect/testing"
import { inBatchStore } from "../reviews/batch/store.ts"
import { decide, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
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

const submissionsFor = Effect.fnUntraced(function* (request: EventRequest) {
  const sample = yield* Effect.promise(cartSubmission)
  return (target: { sessionId?: string, issueKey?: string }) =>
    write(request, "POST", "", { ...sample, ...target }).pipe(Effect.flatMap(savedRecord))
})

const lists = (sessions: string[], issues: string[]) => ({
  sessions: sessions.map((id) => ({ id, folder: "" })),
  issues: issues.map((key) => ({ key, title: "" })),
})

it.effect("merges submission targets with review targets and omits empty identifiers", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const shared = { sessionId: "s-shared", issueKey: "SHARED-TASK" }
    yield* upload(request, form({ ...textItem, ...shared }), "shared item")
    const submit = yield* submissionsFor(request)
    const records = yield* Effect.forEach([
      shared, {}, { issueKey: "ONLY-TASK" }, { sessionId: "s-only" },
      { sessionId: "s-both", issueKey: "BOTH-TASK" },
    ], submit)
    const { submissions, sessions, issues } = yield* firstSnapshot(request)
    expect(submissions).toHaveLength(records.length)
    for (const record of records) expect(submissions).toContainEqual(record)
    expect({ sessions, issues }).toStrictEqual(lists(
      ["s-both", "s-only", "s-shared"], ["BOTH-TASK", "ONLY-TASK", "SHARED-TASK"],
    ))
  })))

it.effect("changes only the assigned submission and its sorted targets after reassignment", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openEventHttp
    const review = (sessionId: string, issueKey: string) =>
      upload(request, form({ ...textItem, sessionId, issueKey }), issueKey)
    const known = yield* review("s-known", "KNOWN-TASK")
    const other = yield* review("s-other", "OTHER-TASK")
    const first = yield* decide(request, known.reviewId, "Keep the current wording.")
    yield* TestClock.adjust(1)
    const last = yield* decide(request, other.reviewId, "Use the updated wording.")
    const submit = yield* submissionsFor(request)
    const assigned = yield* submit({ sessionId: "s-assigned", issueKey: "ASSIGNED-TASK" })
    const untouched = yield* submit({})
    const before = yield* firstSnapshot(request)
    const ids = [assigned.id, untouched.id].toSorted()
    expect(before.reviews.map(({ id }) => id)).toStrictEqual([known.reviewId, other.reviewId].toSorted())
    expect(before).toStrictEqual({
      reviews: before.reviews,
      decisions: [last, first],
      submissions: ids.map((id) => id === assigned.id ? assigned : untouched),
      ...lists(["s-assigned", "s-known", "s-other"], ["ASSIGNED-TASK", "KNOWN-TASK", "OTHER-TASK"]),
    })
    const target = { sessionId: "s-reassigned", issueKey: "REASSIGNED-TASK" }
    const response = yield* write(request, "PATCH", `${assigned.id}/assignment`, target)
    const expected = { ...assigned, ...target }
    expect(yield* savedRecord(response)).toStrictEqual(expected)
    expect(yield* firstSnapshot(request)).toStrictEqual({
      reviews: before.reviews,
      decisions: [last, first],
      submissions: ids.map((id) => id === assigned.id ? expected : untouched),
      ...lists(["s-known", "s-other", target.sessionId], ["KNOWN-TASK", "OTHER-TASK", target.issueKey]),
    })
  })))
