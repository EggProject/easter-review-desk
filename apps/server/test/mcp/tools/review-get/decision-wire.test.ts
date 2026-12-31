import { readFileSync } from "node:fs"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { afterAll, vi } from "vitest"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { base, textItem } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { transientTestStore } from "../../../storage/test-store.ts"
import { prepareDecisions, reviewIds } from "./golden-decisions.ts"
import { openGoldenServer } from "./golden-server.ts"
import { goldenWire, instant } from "./golden-wire.ts"

// Fix identifiers at allocation, including the crop names signed into media URLs.
vi.mock(import("node:crypto"), async load => {
  let index = 0
  return { ...await load(), randomUUID: () => `00000000-0000-4000-8000-${String(++index).padStart(12, "0")}` as const }
})
afterAll(() => { vi.doUnmock("node:crypto") })

const searches = [
  [undefined, 5], ["Egyik sem", 3], ["egyik", 3], ["SEM", 3], ["rendben", 2],
  ["változtatás kell", 2], ["24 rendben", 2], [". jelölés", 2], ["1280, 2. jel", 2],
] as const

// Every record is the original response body. The newline only separates JSON-RPC messages.
function golden(file: string, records: Buffer[]) {
  const path = new URL("./goldens/" + file, import.meta.url)
  const bytes = Buffer.concat(records.flatMap(record => [record, Buffer.from("\n")]))
  expect(bytes.equals(readFileSync(path)), file).toBe(true)
}

const compareDecisions = Effect.fnUntraced(function* (folder: string) {
  const wire = goldenWire(yield* openGoldenServer(folder))
  const listed = yield* wire.list()
  const follows = yield* prepareDecisions(folder, wire)
  const searchesReceived: Buffer[] = []
  for (const [text, count] of searches) {
    const response = yield* wire.call("decisions_search", text === undefined ? {} : { text })
    expect(response.result).toHaveProperty("structuredContent.decisions.length", count)
    searchesReceived.push(response.bytes)
  }

  const snapshots: Buffer[] = []
  for (const review_id of reviewIds) {
    const snapshot = yield* wire.call("review_get", { review_id })
    snapshots.push(snapshot.bytes)
    const completed = yield* wire.completed(review_id + ":1")
    expect(completed.result).toMatchObject({ status: "completed", resultType: "complete" })
    follows.push(completed.bytes)
    for (const tasks of [true, false]) {
      const immediate = yield* wire.call("review_follow", { review_id }, tasks)
      expect(immediate.result).toHaveProperty("structuredContent.decisionId")
      follows.push(immediate.bytes)
    }
  }

  const delivered = yield* wire.call("review_send", {
    session_id: base.sessionId, review: {
      kind: "text", title: base.title, question: base.question, issue: base.issueKey, page: base.page,
      before: textItem.before, after: textItem.after,
    },
  })
  expect(delivered.result).toHaveProperty("structuredContent.previousDecisions.length", reviewIds.length)
  golden("tools-list.json", [listed.bytes])
  golden("decisions-search.jsonl", searchesReceived)
  golden("review-get.jsonl", snapshots)
  golden("review-follow.jsonl", follows)
  golden("review-send.json", [delivered.bytes])
})

it.effect("matches the complete MCP replies recorded on main 83ce5396 before the decision migrations", () =>
  Effect.gen(function* () {
    yield* TestClock.setTime(instant)
    const folder = yield* tempFolder
    yield* compareDecisions(folder).pipe(Effect.provide(Layer.mergeAll(
      transientTestStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))))
  }))
