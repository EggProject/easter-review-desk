import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import type { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { DecisionRow } from "@easter-review-desk-mcp/contract/mcp/decision-row"
import { DecisionsSearchResult } from "@easter-review-desk-mcp/contract/mcp/decisions-search"
import { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { accentControl, accentDecision, accentQueries } from "../../../../../packages/test-kit/fixtures/decision-accent-search.ts"
import { at, earlier, matchedDecision, matchPage, otherDecisions } from "../../../../server/test/queries/sample.ts"
import { seedDecision, seedDesk } from "../../../../server/test/queries/seed.ts"
import { withQueryServer, withStdio } from "./fixture.ts"

const decodeResult = Schema.decodeUnknownSync(DecisionsSearchResult, mcpParseOptions)
const decisionRow = Schema.decodeUnknownSync(DecisionRow)

it.effect("returns the exact six decision fields for the caller and another session", () =>
  withQueryServer((request, address) => Effect.gen(function* () {
    yield* seedDesk(request)
    yield* Effect.promise(() => withStdio(address, async (search) => {
      expect(await search({})).toStrictEqual({
        content: [],
        structuredContent: { decisions: [otherDecisions[0], matchedDecision, otherDecisions[1]].map((row) => decisionRow(row)) },
      })
    }))
  })))

const filterCases = [
  { field: "text", input: { text: "decision-earlier" }, ids: ["decision-earlier"] },
  { field: "issue", input: { issue: "SHOP-102" }, ids: ["decision-other-issue"] },
  { field: "outcome", input: { outcome: "rejected" }, ids: ["decision-earlier"] },
  { field: "period.from alone", input: { period: { from: "2026-01-03T13:00:00+01:00" } }, ids: ["decision-other-issue", "decision-match"] },
  { field: "period.to alone", input: { period: { to: earlier } }, ids: ["decision-earlier"] },
  { field: "both period bounds", input: { period: { from: at, to: at } }, ids: ["decision-other-issue", "decision-match"] },
  {
    field: "the empty filter intersection",
    input: { text: matchPage, issue: "SHOP-102", outcome: "accepted", period: { from: at, to: at } },
    ids: [],
  },
]

it.effect.each(filterCases)("returns the expected IDs for $field", ({ input, ids }) =>
  withQueryServer((request, address) => Effect.gen(function* () {
    yield* seedDesk(request)
    yield* Effect.promise(() => withStdio(address, async (search) => {
      const { content, structuredContent } = decodeResult(await search(input))
      expect(content).toStrictEqual([])
      expect(structuredContent.decisions.map(({ id }) => id)).toStrictEqual(ids)
    }))
  })))

it.effect("returns only decision-match when all five filters are combined", () =>
  withQueryServer((request, address) => Effect.gen(function* () {
    yield* seedDecision(request, matchedDecision, matchPage)
    const controls: readonly (Partial<Decision> & { id: string; page?: string })[] = [
      { id: "control-text", page: "Másik oldal" },
      { id: "control-issue", issueKey: "SHOP-102" },
      { id: "control-outcome", outcome: "rejected" },
      { id: "control-from", at: earlier },
      { id: "control-to", at: "2026-01-04T12:00:00.000Z" },
    ]
    for (const { page = matchPage, ...control } of controls) {
      yield* seedDecision(request, { ...matchedDecision, ...control, reviewId: `review-${control.id}` }, page)
    }
    yield* Effect.promise(() => withStdio(address, async (search) => {
      const { structuredContent } = decodeResult(await search({
        text: matchPage, issue: matchedDecision.issueKey, outcome: matchedDecision.outcome, period: { from: at, to: at },
      }))
      expect(structuredContent.decisions.map(({ id }) => id)).toStrictEqual(["decision-match"])
    }))
  })))

it.effect("returns a Hungarian tool error without results when the server responds with HTTP 500", () =>
  Effect.gen(function* () {
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({ hostname: kit.fixtures.host, port: kit.fixtures.port, fetch: () => new Response("Failure", { status: 500 }) })),
      (running) => Effect.promise(() => running.stop(true)),
    )
    yield* Effect.promise(() => withStdio(server.url.origin, async (search) => {
      const error = Schema.decodeUnknownSync(ToolError, mcpParseOptions)(await search({}))
      expect(error).toStrictEqual({
        isError: true,
        content: [{ type: "text", text: "DecisionQueryFailed: A döntések lekérdezése sikertelen (HTTP 500)." }],
      })
    }))
  }))

it.effect.each([
  { field: "period.from", input: { period: { from: "2026-02-31T12:00:00Z" } } },
  { field: "period.to", input: { period: { to: "yesterday" } } },
  { field: "outcome", input: { outcome: "approved" } },
])("returns a typed error naming invalid $field", ({ field, input }) =>
  withQueryServer((_, address) => Effect.promise(() => withStdio(address, async (search) => {
    const error = Schema.decodeUnknownSync(ToolError, mcpParseOptions)(await search(input))
    expect(error.content[0].text).toContain(`${field}:`)
  }))))

it.effect("finds only decision-match for the submitted Termékkártya page metadata", () =>
  withQueryServer((request, address) => Effect.gen(function* () {
    yield* seedDesk(request)
    yield* Effect.promise(() => withStdio(address, async (search) => {
      const all = decodeResult(await search({})).structuredContent.decisions
      expect(all.map(({ id }) => id)).toContain("decision-other-issue")
      for (const { id, reviewTitle, optionLabel, note } of all) {
        expect([id, reviewTitle, optionLabel, note].join(" "), id).not.toContain(matchPage)
      }
      const result = decodeResult(await search({ text: matchPage }))
      expect(result.structuredContent.decisions.map(({ id }) => id)).toStrictEqual(["decision-match"])
    }))
  })))

it.effect("finds only D-PRICE for ar and AR on the same connection with the shared control", () =>
  withQueryServer((request, address) => Effect.gen(function* () {
    yield* seedDecision(request, accentDecision)
    yield* seedDecision(request, accentControl)
    yield* Effect.promise(() => withStdio(address, async (search) => {
      for (const text of accentQueries) {
        const result = decodeResult(await search({ text }))
        expect(result.structuredContent.decisions.map(({ id }) => id), text).toStrictEqual(["D-PRICE"])
      }
    }))
  })))
