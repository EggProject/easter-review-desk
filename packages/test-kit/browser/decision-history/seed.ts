import { Effect } from "effect"
import { accentControl, accentDecision } from "../../fixtures/decision-accent-search.ts"
import { openQueryHttp, type QueryRequest } from "../../../../apps/server/test/queries/http.ts"
import { seedDecision, uploadReview } from "../../../../apps/server/test/queries/seed.ts"
import { decodeDecision, patchFrame } from "../../../../apps/server/test/reviews/batch/requests.ts"
import { batchUpload, firstNote } from "../../../../apps/server/test/reviews/batch/samples.ts"
import { openBatchStore } from "../../../../apps/server/test/reviews/batch/store.ts"
import { form, textItem, upload } from "../../../../apps/server/test/reviews/intake/requests.ts"
import { restartNotes, historyNotes, waitingIds, type FixtureCase } from "./cases.ts"
import { saveDecision, submitRound } from "./seed-rounds.ts"

const instant = (index: number) => Date.UTC(2026, 0, index + 1)

const seedHistory = Effect.fnUntraced(function* (folder: string, request: QueryRequest) {
  const saved = []
  for (const [index, title] of ["Címsor", "Gombhely", "Betűköz"].entries()) {
    const note = historyNotes[index]
    if (note === undefined) throw new Error("Missing decision note")
    const { reviewId } = yield* upload(request, form({
      ...textItem, title, sessionId: index === 1 ? "s-w27" : "s-w22",
      issueKey: index === 1 ? "SHOP-102" : "SHOP-101",
    }), title)
    saved.push(yield* saveDecision(request, reviewId, {
      outcome: index === 1 ? "rejected" : "accepted", note,
    }, instant(index)))
  }
  const pair = yield* submitRound(folder, request, "before-after", 1)
  saved.push(yield* saveDecision(request, pair.reviewId, {
    outcome: "accepted-with-changes", optionId: pair.option.id, note: historyNotes[3],
  }, instant(3)))
  for (const [index, id] of waitingIds.entries()) {
    yield* uploadReview(request, id, {
      ...textItem, title: index === 0 ? "Pénztár ellenőrzése" : "Kosár ellenőrzése",
      sessionId: index === 0 ? "s-w27" : "s-w22",
    })
  }
  return { saved, pair }
})

const seedArchive = Effect.fnUntraced(function* (
  folder: string, request: QueryRequest, kind: "before-after" | "html",
) {
  const first = yield* submitRound(folder, request, kind, 1)
  const original = yield* saveDecision(request, first.reviewId, {
    outcome: "accepted-with-changes", optionId: first.option.id,
    note: "Az első kör megjegyzése.",
  }, instant(0))
  const second = yield* submitRound(folder, request, kind, 2, first.reviewId)
  const latest = yield* saveDecision(request, second.reviewId, {
    outcome: "rejected", note: "A második kör megjegyzése.",
  }, instant(1))
  return { first, original, second, latest }
})

export const seedBeforeRestart = (folder: string) => openBatchStore(folder, Effect.gen(function* () {
  const { request } = yield* openQueryHttp
  const first = yield* upload(request, form(textItem), "first ordinary review")
  yield* saveDecision(request, first.reviewId, { outcome: "accepted", note: restartNotes[0] }, instant(0))
  const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "batch between ordinary reviews")
  yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: firstNote })
  const finished = yield* decodeDecision(yield* request(`/api/reviews/${reviewId}/frames/finish`, {
    method: "POST", headers: { "content-type": "application/json" },
  }, instant(1)))
  if (finished.note !== restartNotes[1]) throw new Error("Unexpected saved batch note")
}))

export const seedCase = Effect.fnUntraced(function* (
  folder: string, request: QueryRequest, scenario: FixtureCase,
) {
  switch (scenario) {
    case "history": return yield* seedHistory(folder, request)
    case "picture": return yield* seedArchive(folder, request, "before-after")
    case "html": return yield* seedArchive(folder, request, "html")
    case "accent":
      yield* seedDecision(request, accentDecision)
      yield* seedDecision(request, accentControl)
      return {}
    case "restart": {
      const last = yield* upload(request, form(textItem), "third ordinary review")
      return yield* saveDecision(request, last.reviewId, { outcome: "accepted", note: restartNotes[2] }, instant(2))
    }
  }
})
