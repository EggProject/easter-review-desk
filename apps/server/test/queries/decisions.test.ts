import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { encodeDecisionLabels, type DecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { noOptionLabel, type Decision } from "@easter-review-desk/domain-schemas/decision"
import { DeskSnapshot } from "@easter-review-desk/http-contract/events/events"
import { DecisionResults } from "@easter-review-desk/http-contract/queries/shapes"
import type { DecisionRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { accentControl, accentDecision, accentQueries } from "@easter-review-desk/test-fixtures/decision-accent-search"
import { decodeDecision, patchFrame, send } from "../reviews/batch/requests.ts"
import { batchUpload, firstNote, ownMark, secondNote } from "../reviews/batch/samples.ts"
import { upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { changeMark } from "../reviews/marks/requests.ts"
import { inBatchStore, openBatchStore } from "../reviews/batch/store.ts"
import { openQueryHttp, type QueryRequest } from "./http.ts"
import { at, earlier, matchedDecision, matchingQuery, matchPage, otherDecisions, textItem } from "./sample.ts"
import { readJson, seedDecision, seedDesk, uploadReview } from "./seed.ts"

const search = Effect.fnUntraced(function* (request: QueryRequest, filters: Record<string, string>) {
  const query = new URLSearchParams(filters)
  const response = yield* request(`/api/decisions?${query.toString()}`)
  expect(response.status, query.toString()).toBe(200)
  const raw = yield* readJson(response)
  const results = Schema.decodeUnknownSync(DecisionResults)(raw)
  // A decoder may strip unexpected keys. Check the actual HTTP payload as well.
  expect(raw, query.toString()).toStrictEqual(results)
  return results.decisions
})

it.effect("intersects text, issue, outcome and inclusive date bounds across sessions, returning complete rows or an empty list", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    expect(yield* search(request, matchingQuery), "other session decision-match at both bounds").toStrictEqual([{
      id: "decision-match", outcome: "accepted", optionLabel: "Kiemelés", note: "Mehet.",
      reviewTitle: "Kártya elrendezése", at,
    }])
    const cases = [
      { key: "text", value: "nonmatching text" },
      { key: "issue", value: "SHOP-MISSING" },
      { key: "outcome", value: "rejected" },
      { key: "from", value: "2026-01-03T12:00:00.001Z" },
      { key: "to", value: "2026-01-03T11:59:59.999Z" },
    ]
    for (const { key, value } of cases) {
      expect(yield* search(request, { ...matchingQuery, [key]: value }), `${key} = ${value}`).toStrictEqual([])
    }
    const offset = yield* search(request, { ...matchingQuery, from: "2026-01-03T13:00:00+01:00" })
    expect(offset.map(({ id }) => id), "offset at the inclusive lower bound").toStrictEqual(["decision-match"])
    const rejected = yield* search(request, { ...matchingQuery, outcome: "rejected", from: earlier })
    expect(rejected.map(({ id }) => id), "earlier decision when both filters allow it").toStrictEqual(["decision-earlier"])
  })))

it.effect("finds decision-match by its original submitted page alone, including after a later round changes the page", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    yield* uploadReview(request, matchedDecision.reviewId, {
      ...textItem, page: "New page", sessionId: matchedDecision.sessionId,
    })
    const decisions = yield* search(request, { text: matchPage })
    expect(decisions.map(({ id }) => id), `submitted page ${matchPage}`).toStrictEqual(["decision-match"])
    const all = yield* search(request, {})
    expect(all).toHaveLength(3)
    for (const { id, reviewTitle, optionLabel, note } of all) {
      expect([reviewTitle, optionLabel, note].join(" "), id).not.toContain(matchPage)
    }
  })))

it.effect("returns only D-PRICE for each accent-free ar and AR query with the shared Ár fixture and control", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    for (const fixture of [accentDecision, accentControl]) {
      yield* seedDecision(request, fixture)
    }
    for (const text of accentQueries) {
      const results = yield* search(request, { text })
      expect(results.map(({ id }) => id), `search text ${text}`).toStrictEqual(["D-PRICE"])
    }
  })))

it.effect("rejects malformed date and outcome filters through the HTTP schema", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    for (const filter of ["from=2026-02-31T12:00:00Z", "to=yesterday", "outcome=approved"]) {
      const response = yield* request(`/api/decisions?${filter}`)
      expect(response.status, filter).toBe(400)
    }
  })))

const hungarian: DecisionLabels = {
  language: "hu", noOption: "Egyik sem",
  batch: { other: "{{ok}} rendben, {{count}} változtatás kell" }, mark: "{{n}}. jelölés",
}
const english: DecisionLabels = {
  language: "en", noOption: "None of these",
  batch: { one: "{{ok}} OK, {{count}} change needed", other: "{{ok}} OK, {{count}} changes needed" }, mark: "mark {{n}}",
}

const StoredLabel = Schema.Array(Schema.Struct({
  outcome: Schema.String, optionId: Schema.NullOr(Schema.String), optionLabel: Schema.String,
}))

const readStoredLabel = Effect.fnUntraced(function* (decisionId: string) {
  const sql = yield* SqlClient.SqlClient
  return Schema.decodeUnknownSync(StoredLabel)(yield* sql`
    SELECT outcome, option_id AS "optionId", option_label AS "optionLabel" FROM review_decision WHERE id = ${decisionId}
  `)
})

const decideThroughHttp = (request: QueryRequest, reviewId: string, payload: DecisionRequest) =>
  send(request, "POST", `${reviewId}/decisions`, payload).pipe(Effect.flatMap(decodeDecision))

it.effect("stores a neutral label and searches supplied words only for an optionless rejection", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    yield* seedDesk(request)
    const blankOption = { id: "blank", label: "", description: "Javaslat címke nélkül.", recommended: false }
    const cases = [
      { reviewId: "review-rejected", options: [], payload: { outcome: "rejected", note: "Új tervet kérek." }, label: noOptionLabel },
      {
        reviewId: "review-rejected-blank", options: [blankOption],
        payload: { outcome: "rejected", optionId: blankOption.id, note: "Ez sem jó." }, label: "",
      },
      { reviewId: "review-accepted", options: [], payload: { outcome: "accepted", note: "" }, label: "" },
      { reviewId: "review-changes", options: [], payload: { outcome: "accepted-with-changes", note: "Nagyobb betű kell." }, label: "" },
      {
        reviewId: "review-changes-unselected", options: [blankOption],
        payload: { outcome: "accepted-with-changes", note: "Nagyobb kép kell." }, label: "",
      },
      { reviewId: "review-explicit", options: [], payload: { outcome: "rejected", note: "Saját címkét kap." }, label: noOptionLabel },
    ] satisfies ReadonlyArray<{ reviewId: string; options: ReadonlyArray<typeof blankOption>; payload: DecisionRequest; label: string }>
    const saved: Decision[] = []
    for (const { reviewId, options, payload, label } of cases) {
      yield* uploadReview(request, reviewId, { ...textItem, options })
      const decision = yield* decideThroughHttp(request, reviewId, payload)
      expect(decision, reviewId).toStrictEqual({
        id: decision.id, reviewId, reviewTitle: textItem.title, issueKey: textItem.issueKey, sessionId: textItem.sessionId,
        outcome: payload.outcome, ...(payload.optionId === undefined ? {} : { optionId: payload.optionId }),
        optionLabel: label, note: payload.note, at,
      })
      expect(yield* readStoredLabel(decision.id), `${reviewId} stored`).toStrictEqual([{
        outcome: payload.outcome, optionId: payload.optionId ?? null, optionLabel: label,
      }])
      saved.push(decision)
    }
    const [rejected, blank, , , , explicit] = saved
    if (!rejected || !blank || !explicit) throw new Error("Missing saved decisions")
    const sql = yield* SqlClient.SqlClient
    yield* sql`UPDATE review_decision SET option_label = 'Saját elutasítás' WHERE id = ${explicit.id}`

    for (const [words, queries, other] of [
      [hungarian, ["Egyik sem", "eGyÍk", "SEM"], english],
      [english, ["None of these", "nónE", "of THÉ"], hungarian],
    ] as const) {
      for (const text of queries) {
        const found = yield* search(request, { text, labels: encodeDecisionLabels(words) })
        // The second review's own note also contains "sem", in either language.
        const noteMatches = text === "SEM" ? [blank.id] : []
        expect(found.map(({ id }) => id), text).toStrictEqual([...noteMatches, rejected.id])
        expect(found.find(row => row.id === rejected.id)?.optionLabel).toBe(words.noOption)
        const otherResults = yield* search(request, { text, labels: encodeDecisionLabels(other) })
        expect(otherResults.map(row => row.id)).toStrictEqual(noteMatches)
        expect((yield* search(request, { text })).map(row => row.id)).toStrictEqual(noteMatches)
      }
    }
    for (const text of [noOptionLabel, "option"]) {
      expect(yield* search(request, { text })).toStrictEqual([])
      for (const words of [hungarian, english]) {
        expect(yield* search(request, { text, labels: encodeDecisionLabels(words) })).toStrictEqual([])
      }
    }
    expect(yield* readStoredLabel(rejected.id)).toStrictEqual([
      { outcome: "rejected", optionId: null, optionLabel: noOptionLabel },
    ])
    const labels = Object.fromEntries((yield* search(request, {})).map(({ id, optionLabel }) => [id, optionLabel]))
    expect(labels).toStrictEqual({
      ...Object.fromEntries(saved.map(({ id, optionLabel }) => [id, optionLabel])),
      [explicit.id]: "Saját elutasítás",
      [matchedDecision.id]: matchedDecision.optionLabel,
      ...Object.fromEntries(otherDecisions.map(({ id, optionLabel }) => [id, optionLabel])),
    })
  })))

it.effect("keeps agent option labels searchable and unchanged even when they match generated labels", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    for (const [index, label] of ["Egyik sem", "no-option", "24 rendben, 2 változtatás kell"].entries()) {
      const reviewId = "review-choice-" + String(index)
      const option = { id: "choice", label, description: "Javaslat.", recommended: true }
      yield* uploadReview(request, reviewId, { ...textItem, options: [option] })
      const note = "Ezt javítsd."
      const decision = yield* decideThroughHttp(request, reviewId, { outcome: "rejected", optionId: option.id, note })
      expect(decision).toMatchObject({ optionId: option.id, optionLabel: label })
      const expected = {
        id: decision.id, outcome: "rejected", optionLabel: label, note, reviewTitle: textItem.title, at,
      }
      for (const words of [undefined, hungarian, english]) {
        const filters: Record<string, string> = words ? { labels: encodeDecisionLabels(words) } : {}
        expect(yield* search(request, { text: label, ...filters })).toStrictEqual([expected])
        expect(yield* search(request, { text: english.noOption, ...filters })).toStrictEqual([])
      }
    }
    const sql = yield* SqlClient.SqlClient
    expect(yield* sql`SELECT option_id, option_label, batch FROM review_decision ORDER BY id`).toStrictEqual([
      { option_id: "choice", option_label: "Egyik sem", batch: null },
      { option_id: "choice", option_label: "no-option", batch: null },
      { option_id: "choice", option_label: "24 rendben, 2 változtatás kell", batch: null },
    ])
  })))

it.effect("searches localized summaries and marked lines from two-frame decisions with zero, one and two changes", () =>
  inBatchStore(folder => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const finish = Effect.fnUntraced(function* (count: 0 | 1 | 2) {
      const { reviewId } = yield* upload(request, yield* batchUpload(folder, 2), "searchable batch")
      if (count > 0) yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
      yield* patchFrame(request, reviewId, "frame-01", count > 0 ? { verdict: "change", note: firstNote } : { verdict: "ok" })
      yield* patchFrame(request, reviewId, "frame-02", count === 2 ? { verdict: "change", note: secondNote } : { verdict: "ok" })
      const { id, outcome, reviewTitle, at } = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      return { id, outcome, reviewTitle, at }
    })
    const zero = yield* finish(0)
    const one = yield* finish(1)
    const two = yield* finish(2)
    const notes = [
      { page: "Admin page 1", width: 1280, text: firstNote },
      { page: "Admin page 1", width: 1280, mark: 2, text: ownMark.note },
      { page: "Admin page 1", width: 390, text: secondNote },
    ]
    const raw = [
      { ...two, optionLabel: "", note: "", batch: { ok: 0, change: 2, notes } },
      { ...one, optionLabel: "", note: "", batch: { ok: 1, change: 1, notes: notes.slice(0, 2) } },
      { ...zero, optionLabel: "", note: "", batch: { ok: 2, change: 0, notes: [] } },
    ]
    const sql = yield* SqlClient.SqlClient
    const before = yield* sql`SELECT * FROM review_decision ORDER BY id`
    expect(yield* search(request, {})).toStrictEqual(raw)
    for (const [words, labels, mark, summaryQuery, markQuery] of [
      [hungarian, ["2 rendben, 0 változtatás kell", "1 rendben, 1 változtatás kell", "0 rendben, 2 változtatás kell"],
        "2. jelölés", "1 VALTOZTATAS kElL", "1280, 2. JeLoLES"],
      [english, ["2 OK, 0 changes needed", "1 OK, 1 change needed", "0 OK, 2 changes needed"],
        "mark 2", "1 CHÁNGE néeded", "1280, MÁrK 2"],
      [{ ...english, batch: { other: english.batch.other } }, ["2 OK, 0 changes needed", "1 OK, 1 changes needed", "0 OK, 2 changes needed"],
        "mark 2", "1 CHÁNGES néeded", "1280, MÁrK 2"],
    ] as const) {
      const filters = { labels: encodeDecisionLabels(words) }
      const line = `Admin page 1, 1280: ${firstNote}\nAdmin page 1, 1280, ${mark}: ${ownMark.note}`
      const localized = [
        { ...two, optionLabel: labels[2], note: `${line}\nAdmin page 1, 390: ${secondNote}` },
        { ...one, optionLabel: labels[1], note: line },
        { ...zero, optionLabel: labels[0], note: "" },
      ]
      expect(yield* search(request, filters)).toStrictEqual(localized)
      expect(yield* search(request, { ...filters, text: summaryQuery })).toStrictEqual([localized[1]])
      expect(yield* search(request, { ...filters, text: markQuery })).toStrictEqual(localized.slice(0, 2))
      expect(yield* search(request, { ...filters, text: "390: A MENTES" })).toStrictEqual([localized[0]])
      expect(yield* search(request, { ...filters, text: "mezO tul szeles.\nADMIN" })).toStrictEqual(localized.slice(0, 2))
      const foreign = words.language === "hu" ? ["change needed", "mark 2"] : ["rendben", "jelölés"]
      for (const text of foreign) {
        expect(yield* search(request, { ...filters, text })).toStrictEqual([])
        expect(yield* search(request, { text })).toStrictEqual([])
      }
    }
    expect(yield* search(request, {})).toStrictEqual(raw)
    expect(yield* sql`SELECT * FROM review_decision ORDER BY id`).toStrictEqual(before)
  })))

it.effect("rejects malformed or incomplete labels and accepts both language codes or no labels", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    for (const labels of [
      "{", "null", "[]", "false", "{}", JSON.stringify("hu"),
      ...[
        { language: "de" }, { language: undefined }, { language: 42 },
        { noOption: undefined }, { noOption: "" }, { noOption: " " }, { noOption: 1 },
        { mark: undefined }, { mark: "" }, { mark: "{{id}}" }, { mark: 2 },
        { batch: null }, { batch: {} }, { batch: { other: false } }, { batch: { other: "{{ok}}" } },
        { batch: { other: "{{count}}" } }, { batch: { other: "{{count}} {{ok}} {{oops}}" } },
        { batch: { ...english.batch, one: "" } },
      ].map(patch => JSON.stringify({ ...english, ...patch })),
    ]) {
      const response = yield* request("/api/decisions?" + new URLSearchParams({ labels }).toString())
      expect(response.status, labels).toBe(400)
    }
    for (const words of [english, hungarian]) {
      expect(yield* search(request, { labels: encodeDecisionLabels(words) })).toStrictEqual([])
    }
    expect(yield* search(request, {})).toStrictEqual([])
  })))

const Read = Schema.Struct({ status: Schema.Number, body: Schema.String })

const readInNewBun = (folder: string, reviewId: string) => {
  const result = spawnSync(process.execPath, ["--eval", `
    import { Effect, Schema } from "effect"
    import { openBatchStore } from ${JSON.stringify(fileURLToPath(new URL("../reviews/batch/store.ts", import.meta.url)))}
    import { openQueryHttp } from ${JSON.stringify(fileURLToPath(new URL("./http.ts", import.meta.url)))}
    const [folder, reviewId] = Schema.decodeUnknownSync(Schema.Tuple([Schema.String, Schema.String]))(
      process.argv.slice(-2))
    const result = await Effect.runPromise(openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const read = (path) => Effect.flatMap(request(path), (response) =>
        Effect.promise(async () => ({ status: response.status, body: await response.text() })))
      return {
        events: yield* read("/api/events"),
        review: yield* read("/api/reviews/" + encodeURIComponent(reviewId)),
        search: yield* read("/api/decisions?text=" + encodeURIComponent("Régi, címke nélküli sor.")),
      }
    })))
    console.log(JSON.stringify(result))
  `, folder, reviewId], { encoding: "utf8" })
  expect(result.error).toBeUndefined()
  expect(result.status, result.stderr).toBe(0)
  const { events, review, search: found } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    events: Read, review: Read, search: Read,
  })))(result.stdout)
  for (const [name, { status }] of Object.entries({ events, review, search: found })) expect(status, name).toBe(200)
  const data = events.body.match(/^data: ?(.+)$/m)?.[1]
  if (data === undefined) throw new Error(`Missing event data: ${events.body}`)
  return {
    snapshot: Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
      kind: Schema.Literal("snapshot"), state: DeskSnapshot,
    })))(data).state,
    review: Schema.decodeUnknownSync(Schema.fromJsonString(SnapshotResponse))(review.body),
    search: Schema.decodeUnknownSync(Schema.fromJsonString(DecisionResults))(found.body).decisions,
  }
}

it.effect("projects a legacy empty rejection into the desk snapshot, the review and search after a Bun restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const reviewId = "review-legacy"
    const legacy = yield* openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      yield* seedDesk(request)
      yield* uploadReview(request, reviewId, { ...textItem, title: "Régi elutasítás" })
      const decision = yield* decideThroughHttp(request, reviewId, { outcome: "rejected", note: "Régi, címke nélküli sor." })
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE review_decision SET option_label = '' WHERE id = ${decision.id}`
      expect(yield* readStoredLabel(decision.id), "legacy row").toStrictEqual([
        { outcome: "rejected", optionId: null, optionLabel: "" },
      ])
      return decision
    }))
    expect(legacy).not.toHaveProperty("optionId")
    const expected = { ...legacy, optionLabel: noOptionLabel }

    const restarted = readInNewBun(folder, reviewId)
    expect(restarted.snapshot.decisions.find(({ id }) => id === legacy.id), "snapshot decisions").toStrictEqual(expected)
    expect(restarted.snapshot.decisions.filter(({ id }) => id !== legacy.id), "explicit labels").toStrictEqual([
      otherDecisions[0], matchedDecision, otherDecisions[1],
    ])
    const embedded = restarted.snapshot.reviews.find(({ id }) => id === reviewId)
    expect(embedded?.decisionId, "snapshot review links the projected decision").toBe(legacy.id)
    expect(restarted.review.decision, "GET /api/reviews/:id").toStrictEqual(expected)
    expect(restarted.search.map(({ id, optionLabel }) => ({ id, optionLabel })), "search").toStrictEqual([
      { id: legacy.id, optionLabel: noOptionLabel },
    ])
    expect(yield* openBatchStore(folder, readStoredLabel(legacy.id)), "stored row after the reads").toStrictEqual([
      { outcome: "rejected", optionId: null, optionLabel: "" },
    ])
  })))
