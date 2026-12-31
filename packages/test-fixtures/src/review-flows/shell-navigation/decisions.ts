import { readFile } from "node:fs/promises"
import { expect } from "@playwright/test"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Schema } from "effect"
import { sampleFiles } from "../../browser/review-flows/shared/seed.ts"
import { queue } from "./queue.ts"
import { deskUploads, samples, seedSubmissions } from "./uploads.ts"
import { postDecision, readDecisionDetail, readDeskReviews, setClock, uploadReview } from "../../browser/app-routes/api.ts"

const decode = Schema.decodeUnknownSync(Schema.Struct({ decisions: Schema.Array(Decision) }))

export async function sampleDecisions() {
  return decode(JSON.parse(await readFile(new URL("../../../../test-kit/fixtures/prototype/snapshot.json", import.meta.url), "utf8"))).decisions
}

type Step =
  | { readonly at: string; readonly round: number; readonly key: string }
  | { readonly at: string; readonly decision: Decision }

// Replays every sample round and decision in time order, so the server allocates the sample's decision IDs.
export async function seedDesk(url: string) {
  const snapshot = await samples()
  const decisions = await sampleDecisions()
  const uploads = (await deskUploads(snapshot.reviews)).map((upload) => ({ ...upload, files: sampleFiles(upload.files) }))
  const steps: Step[] = [
    ...snapshot.reviews.flatMap(({ id, rounds }) => rounds.map(({ n, at }) => ({ at, round: n, key: id }))),
    ...decisions.map((decision) => ({ at: decision.at, decision })),
  ]
  steps.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const ids = new Map<string, string>()
  const savedId = (key: string) => {
    const id = ids.get(key)
    if (id === undefined) throw new Error(`No saved ID for ${key}`)
    return id
  }
  for (const step of steps) {
    if ("decision" in step) {
      const { id, reviewId, outcome, optionId, note, at } = step.decision
      const saved = await postDecision(url, savedId(reviewId), { outcome, note, ...(optionId === undefined ? {} : { optionId }) }, at)
      expect(saved.id).toBe(id)
      continue
    }
    const upload = uploads.find(({ review }) => review.id === step.key)
    const round = upload?.review.rounds.find(({ n }) => n === step.round)
    if (!upload || !round) throw new Error(`Missing sample round ${step.key} ${String(step.round)}`)
    const reviewId = ids.get(step.key)
    const saved = await uploadReview(url, { ...upload.meta, summary: round.summary, ...(reviewId === undefined ? {} : { reviewId }) },
      upload.files, step.at)
    expect(saved.round).toBe(step.round)
    ids.set(step.key, saved.reviewId)
  }
  for (const { review } of uploads) {
    for (const { author, text, at } of review.comments) {
      const response = await fetch(`${url}/api/reviews/${savedId(review.id)}/comments`, {
        method: "POST", headers: { "content-type": "application/json", "x-test-clock": at },
        body: JSON.stringify({ author, text }),
      })
      expect(response.status, await response.text()).toBe(200)
    }
  }
  await seedSubmissions(url, snapshot.submissions)
  await setClock(url, queue.clock)
  const reviews = await readDeskReviews(url)
  for (const { review } of uploads) {
    expect(reviews.find(({ id }) => id === savedId(review.id))).toMatchObject({
      sessionId: review.sessionId, issueKey: review.issueKey, title: review.title,
    })
  }
  for (const { id, reviewId, outcome, optionId, note, at } of decisions) {
    expect((await readDecisionDetail(url, id)).decision).toMatchObject({
      id, reviewId: savedId(reviewId), outcome, note, at, ...(optionId === undefined ? {} : { optionId }),
    })
  }
  const arrival = uploads.find(({ review }) => review.id === "r-menu")
  if (!arrival) throw new Error("Missing r-menu sample")
  return { snapshot, decisions, savedId, arrival }
}
