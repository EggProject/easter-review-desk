import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { ReviewWithdrawResult } from "@easter-review-desk-mcp/contract/mcp/review-withdraw"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import type { QueryRequest } from "../../../../server/test/queries/http.ts"
import { toolError, withChangesServer, withStdio } from "./fixture.ts"
import { decide, readDecisions, readSnapshot } from "./seed.ts"
import { uploadPair } from "./uploads.ts"

const decodeResult = Schema.decodeUnknownSync(ReviewWithdrawResult, mcpParseOptions)

function seedHistory(request: QueryRequest, folder: string, id: string) {
  return Effect.gen(function* () {
    yield* uploadPair(request, folder, id, {
      title: "Kosár gomb", question: "Maradjon a rövidebb felirat?", summary: "Első kör.",
    })
    const decision = yield* decide(request, id, {
      outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb.",
    })
    yield* uploadPair(request, folder, id, {
      title: "Kosár gomb", question: "Maradjon a rövidebb felirat?", summary: "A gomb feljebb került.",
    })
    const response = yield* request(`/api/reviews/${id}/markers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "before-after", author: "user", sideId: "a", width: 390,
        x: 0.1, y: 0.2, w: 0.3, h: 0.4, note: "Maradjon a keretben.",
      }),
    })
    expect(response.status).toBe(200)
    return decision
  })
}

it.live("withdraws a waiting review with a reason and keeps its rounds, decision and marks", () =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    const decision = yield* seedHistory(request, folder, "r-withdraw")
    expect(decision.note).toBe("A gomb kerüljön feljebb.")
    const before = yield* readSnapshot(request, "r-withdraw")
    const decisionsBefore = yield* readDecisions(request)
    expect(before.status).toBe("waiting-user")
    expect(before.rounds.map(({ n }) => n)).toStrictEqual([1, 2])
    expect(before.rounds[0]).toMatchObject({
      n: 1, summary: "Első kör.", outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb.",
    })
    expect(before.rounds[1]).toMatchObject({ n: 2, summary: "A gomb feljebb került." })
    expect(before.markers).toHaveLength(1)
    expect(decisionsBefore).toHaveLength(1)
    expect(decisionsBefore[0]).toMatchObject({
      id: "D-0001", outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb.",
    })

    yield* Effect.promise(() => withStdio(address, async (call) => {
      expect(decodeResult(await call("review_withdraw", {
        review_id: "r-withdraw", reason: "A terv megváltozott.",
      }))).toStrictEqual({ content: [{ type: "text", text: "Tétel visszavonva." }] })
    }))

    const after = yield* readSnapshot(request, "r-withdraw")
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
    const decisionsBefore = yield* readDecisions(request)

    yield* Effect.promise(() => withStdio(address, async (call) => {
      const empty = toolError(await call("review_withdraw", { review_id: "review-guard", reason: "" }))
      expect(empty.isError).toBe(true)
      expect(empty.content[0].text).toContain("review_withdraw")
      expect(empty.content[0].text).toContain("reason")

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
