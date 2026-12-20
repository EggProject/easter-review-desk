import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { ReviewWithdrawResult } from "@easter-review-desk-mcp/contract/mcp/review-withdraw"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { readLifecycle } from "../../../../server/src/reviews/lifecycle/read.ts"
import { readMarks } from "../../../../server/src/reviews/marks/read.ts"
import { SqlClient } from "effect/sql"
import { toolError, withChangesServer, withStdio } from "./fixture.ts"
import type { QueryRequest } from "./http.ts"
import { decide, readDecisions, readSnapshot } from "./seed.ts"
import { uploadPair } from "./uploads.ts"

const decodeResult = Schema.decodeUnknownSync(ReviewWithdrawResult, mcpParseOptions)

const readStoredHistory = Effect.fnUntraced(function* (id: string) {
  const lifecycle = yield* readLifecycle(id)
  const marks = (yield* readMarks(id)).map(({ n, markers }) => ({ n, markers }))
  return { lifecycle, marks }
})

const seedMark = Effect.fnUntraced(function* (request: QueryRequest, id: string, note: string) {
  const response = yield* request(reviewsRoutes.saveMark.replace(":reviewId", encodeURIComponent(id)), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "before-after", author: "user", sideId: "a", width: 390,
      x: 0.1, y: 0.2, w: 0.3, h: 0.4, note,
    }),
  })
  expect(response.status).toBe(200)
})

function seedHistory(request: QueryRequest, folder: string, id: string) {
  return Effect.gen(function* () {
    yield* uploadPair(request, folder, id, {
      title: "Kosár gomb", question: "Maradjon a rövidebb felirat?", summary: "Első kör.",
    })
    yield* seedMark(request, id, "Maradjon a keretben.")
    const decision = yield* decide(request, id, {
      outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb.",
    })
    yield* uploadPair(request, folder, id, {
      title: "Kosár gomb", question: "Maradjon a rövidebb felirat?", summary: "A gomb feljebb került.",
    })
    yield* seedMark(request, id, "Most feljebb került.")
    return decision
  })
}

it.live("withdraws a waiting review with a reason and keeps its rounds, decision and marks", () =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    const decision = yield* seedHistory(request, folder, "r-withdraw")
    expect(decision.note).toBe("A gomb kerüljön feljebb.")
    const before = yield* readSnapshot(request, "r-withdraw")
    const storedBefore = yield* readStoredHistory("r-withdraw")
    const decisionsBefore = yield* readDecisions(request)
    expect(before.status).toBe("waiting-user")
    expect(before.rounds.map(({ n }) => n)).toStrictEqual([1, 2])
    expect(before.rounds[0]).toMatchObject({
      n: 1, summary: "Első kör.", outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb.",
    })
    expect(before.rounds[1]).toMatchObject({ n: 2, summary: "A gomb feljebb került." })
    expect(before.markers).toHaveLength(1)
    expect(storedBefore.marks).toMatchObject([
      { n: 1, markers: [{ note: "Maradjon a keretben." }] },
      { n: 2, markers: [{ note: "Most feljebb került." }] },
    ])
    expect(decisionsBefore).toHaveLength(1)
    expect(decisionsBefore[0]).toMatchObject({
      id: "D-0001", outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb.",
    })

    const reason = "A terv megváltozott."
    yield* Effect.promise(() => withStdio(address, async (call) => {
      expect(decodeResult(await call("review_withdraw", {
        review_id: "r-withdraw", reason,
      }))).toStrictEqual({ content: [{ type: "text", text: "Tétel visszavonva." }] })
    }))

    const after = yield* readSnapshot(request, "r-withdraw")
    expect(yield* readStoredHistory("r-withdraw")).toStrictEqual({
      ...storedBefore,
      lifecycle: { ...storedBefore.lifecycle, status: "superseded", withdrawalReason: reason },
    })
    const decisionsAfter = yield* readDecisions(request)
    expect(after.id).toBe("r-withdraw")
    expect(after.status).toBe("superseded")
    expect(after.rounds).toStrictEqual(before.rounds)
    expect(after.markers).toStrictEqual(before.markers)
    expect(after.comments).toStrictEqual(before.comments)
    expect(decisionsAfter).toStrictEqual(decisionsBefore)
  })))

it.live("returns distinct tool errors for an empty reason, a malformed mark and an unknown review without changing stored state", () =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* seedHistory(request, folder, "review-guard")
    const before = yield* readSnapshot(request, "review-guard")
    const storedBefore = yield* readStoredHistory("review-guard")
    const decisionsBefore = yield* readDecisions(request)
    const context = yield* Effect.context<SqlClient.SqlClient>()

    yield* Effect.promise(() => withStdio(address, async (requestTool) => {
      const call: typeof requestTool = async (name, args) => {
        const reply = await requestTool(name, args)
        const stored = await Effect.runPromiseWith(context)(readStoredHistory("review-guard"))
        expect(stored, name).toStrictEqual(storedBefore)
        return reply
      }
      const empty = toolError(await call("review_withdraw", { review_id: "review-guard", reason: "" }))
      expect(empty.isError).toBe(true)
      expect(empty.content[0].text).toContain("review_withdraw")
      expect(empty.content[0].text).toContain("reason")
      expect(empty.content[0].text).toContain("a length of at least 1")

      const blank = toolError(await call("review_withdraw", { review_id: "review-guard", reason: " \n" }))
      expect(blank).toStrictEqual({
        isError: true,
        content: [{ type: "text", text: "review-guard: üres indok." }],
      })

      const missingWithdraw = toolError(await call("review_withdraw", {
        review_id: "review-missing", reason: "A terv megváltozott.",
      }))
      expect(missingWithdraw).toStrictEqual({
        isError: true,
        content: [{ type: "text", text: "review-missing: ismeretlen tétel." }],
      })

      const missingAnnotate = toolError(await call("review_annotate", {
        review_id: "review-missing",
        markers: [{
          n: 1, note: "Itt nézd a gombot.", sideId: "a", width: 390,
          x: 0.1, y: 0.2, w: 0.3, h: 0.4,
        }],
      }))
      expect(missingAnnotate).toStrictEqual({
        isError: true,
        content: [{ type: "text", text: "review-missing: ismeretlen tétel." }],
      })

      const malformed = toolError(await call("review_annotate", {
        review_id: "review-guard",
        markers: [{
          n: 1, note: "Itt nézd a gombot.", sideId: "a", width: 390,
          x: 2, y: 0, w: 0.5, h: 0.5,
        }],
      }))
      expect(malformed.isError).toBe(true)
      expect(malformed.content[0].text).toContain("review_annotate")
      expect(malformed.content[0].text).toContain("markers.0.x")

      const wrongKind = toolError(await call("review_annotate", {
        review_id: "review-guard",
        markers: [{ n: 1, note: "Röviden.", passage: { side: "before", quote: "Kosár" } }],
      }))
      expect(wrongKind).toStrictEqual({
        isError: true,
        content: [{ type: "text", text: "1: a(z) before-after tételhez ez a jelölés nem illik." }],
      })

      const emptyAnnotate = toolError(await call("review_annotate", { review_id: "review-guard" }))
      expect(emptyAnnotate.isError).toBe(true)
      expect(emptyAnnotate.content[0].text).toContain("review_annotate")
    }))

    const after = yield* readSnapshot(request, "review-guard")
    const decisionsAfter = yield* readDecisions(request)
    expect(after).toStrictEqual(before)
    expect(decisionsAfter).toStrictEqual(decisionsBefore)
  })))
