import { reviewsRoutes } from "@easter-review-desk-mcp/contract/http/reviews/group"
import { snapshot } from "../../../../server/test/reviews/batch/snapshot.ts"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem } from "effect"
import { SqlClient } from "effect/sql"
import { readFixtureState } from "../../../../server/test/reviews/marks/state.ts"
import { toolError, withChangesServer, withStdio } from "./fixture.ts"
import { decide } from "./seed.ts"
import { uploadPair } from "./uploads.ts"

const id = "review-pair"
const base = reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(id))
const mark = { n: 7, note: "Itt nézd.", sideId: "a", width: 390, x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
const comment = "A felirat rövidebb."

const stored = Effect.fnUntraced(function* (folder: string) {
  const { files } = yield* snapshot(folder)
  return { review: yield* readFixtureState(id), files }
})

it.live.each([
  { second: { ...mark, n: 8, x: 0.8, w: 0.5 }, reason: "a jelölés nem illik a tételhez" },
  { second: mark, reason: "a jelölés száma már foglalt" },
])("rolls back both marks and the comment when the second mark is refused: $reason", ({ second, reason }) =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* uploadPair(request, folder, id)
    yield* decide(request, id, { outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb." })
    yield* uploadPair(request, folder, id)
    const before = yield* stored(folder)
    expect(before.review.rounds.map(({ n }) => n)).toStrictEqual([1, 2])
    yield* Effect.promise(() => withStdio(address, async (call) => {
      expect(toolError(await call("review_annotate", {
        review_id: id, markers: [mark, second], comment,
      })).content[0].text).toBe(`${id} jelölés vagy megjegyzés: ${reason}.`)
    }))
    expect(yield* stored(folder)).toStrictEqual(before)
  })))

it.live("refuses a stale annotation after a new round opens between the read and write", () => {
  const requests: string[] = []
  let openRound: (() => Promise<Effect.Success<ReturnType<typeof stored>>>) | undefined
  let beforeWrite: Effect.Success<ReturnType<typeof stored>> | undefined
  return withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* uploadPair(request, folder, id)
    yield* decide(request, id, { outcome: "accepted-with-changes", note: "A gomb kerüljön feljebb." })
    const context = yield* Effect.context<SqlClient.SqlClient | FileSystem.FileSystem>()
    openRound = () => Effect.runPromiseWith(context)(Effect.gen(function* () {
      yield* uploadPair(request, folder, id)
      return yield* stored(folder)
    }).pipe(Effect.scoped))
    yield* Effect.promise(() => withStdio(address, async (call) => {
      expect(toolError(await call("review_annotate", {
        review_id: id, markers: [mark], comment,
      })).content[0].text).toBe(`${id} jelölés vagy megjegyzés: a tétel közben új kört kapott.`)
    }))
    expect(requests).toStrictEqual([`GET ${base}`, `POST ${base}/annotation`])
    expect(beforeWrite?.review.rounds.map(({ n }) => n)).toStrictEqual([1, 2])
    expect(yield* stored(folder)).toStrictEqual(beforeWrite)
  }), async (request, handle) => {
    const { pathname } = new URL(request.url)
    requests.push(`${request.method} ${pathname}`)
    if (request.method === "POST" && pathname === reviewsRoutes.saveAnnotation.replace(":reviewId", encodeURIComponent(id))) beforeWrite = await openRound?.()
    return handle(request)
  })
})

it.live("reports the server detail for a mark number below the annotation range", () =>
  withChangesServer(({ request, address, folder }) => Effect.gen(function* () {
    yield* uploadPair(request, folder, id)
    const before = yield* stored(folder)
    yield* Effect.promise(() => withStdio(address, async (call) => {
      const error = toolError(await call("review_annotate", { review_id: id, markers: [{ ...mark, n: 0 }] }))
      expect(error.content[0].text).toContain("HTTP 400")
      expect(error.content[0].text).toContain(String.raw`[\"marks\"][0][\"n\"]`)
    }))
    expect(yield* stored(folder)).toStrictEqual(before)
  })))
