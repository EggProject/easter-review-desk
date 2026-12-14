import { DecisionDetail } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { decodeDecision, patchFrame, send } from "../reviews/batch/requests.ts"
import { batchUpload } from "../reviews/batch/samples.ts"
import { inBatchStore } from "../reviews/batch/store.ts"
import { hash, member, picture, zipFile } from "../reviews/intake/assets.ts"
import { base, decide, form, textItem, upload } from "../reviews/intake/requests.ts"
import { openQueryHttp, type QueryRequest } from "./http.ts"
import { readJson } from "./seed.ts"

const readDetail = Effect.fnUntraced(function* (request: QueryRequest, id: string) {
  const response = yield* request(`/api/decisions/${encodeURIComponent(id)}`)
  expect(response.status, id).toBe(200)
  return Schema.decodeUnknownSync(DecisionDetail)(yield* readJson(response))
})

const sourceHashes = (request: QueryRequest, urls: ReadonlyArray<string | undefined>) =>
  Effect.forEach(urls, (url) => Effect.gen(function* () {
    if (url === undefined) throw new Error("Missing archived media URL")
    expect(url).toMatch(/^\/api\/media\//)
    const response = yield* request(url)
    expect(response.status, url).toBe(200)
    return hash(new Uint8Array(yield* Effect.promise(() => response.arrayBuffer())))
  }))

for (const kind of ["before-after", "html"] as const) {
  it.effect(`reads each ${kind} decision with its own question and both original media hashes`, () =>
    inBatchStore((folder) => Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const results = []
      let reviewId: string | undefined
      for (const n of [1, 2]) {
        const question = `Question for round ${String(n)}?`
        const paths = kind === "html" ? ["a/index.html", "b/index.html"] : ["a.png", "b.png"]
        const sides = paths.map((path, index) => ({
          id: index === 0 ? "a" : "b", label: path,
          images: [{ path, width: 390, commit: `round-${String(n)}` }],
        }))
        const bytes = yield* Effect.forEach(paths, (path, index) => kind === "html"
          ? Effect.succeed(Buffer.from(`<p>Round ${String(n)}, source ${path}</p>`))
          : picture(390, n * 60 + index))
        const archive = yield* zipFile(folder, paths.map((path, index) => {
          const source = bytes[index]
          if (source === undefined) throw new Error(`Missing fixture bytes for ${path}`)
          return member(path, source)
        }))
        const { reviewId: savedId } = yield* upload(request, form({
          ...base, reviewId, question, kind,
          ...(kind === "before-after" ? { sides } : {
            html: {
              flavor: "mockup", widths: [390],
              states: [{ label: "Before", folder: "a", entry: "index.html" },
                { label: "After", folder: "b", entry: "index.html" }],
            },
          }),
        }, ["sources.zip", archive]), question)
        expect(savedId).toBe(reviewId ?? savedId)
        reviewId = savedId
        const decision = yield* decide(request, savedId, `Saved note for round ${String(n)}.`)
        results.push({ decision, n, question, hashes: bytes.map(hash) })
      }

      const [original, latest] = results
      if (original === undefined || latest === undefined) throw new Error("Expected two saved decisions")
      const originalHashes = []
      for (const { decision, n, question, hashes } of [original, latest]) {
        const detail = yield* readDetail(request, decision.id)
        expect(detail.decision).toStrictEqual(decision)
        expect(detail.round).toMatchObject({ n, question, kind })
        const urls = kind === "html"
          ? detail.round.panes?.map(({ bundle }) => bundle.files[bundle.entry])
          : detail.round.sides?.flatMap(({ shots }) => shots.map(({ src }) => src))
        if (urls === undefined) throw new Error(`Missing ${kind} media references`)
        const fetched = yield* sourceHashes(request, urls)
        expect(fetched).toStrictEqual(hashes)
        originalHashes.push(fetched)
      }
      expect(originalHashes[0]?.[0]).not.toBe(originalHashes[1]?.[0])
      expect(originalHashes[0]?.[1]).not.toBe(originalHashes[1]?.[1])
    })))
}

it.effect("returns the saved option ID in the archived decision", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const option = { id: "keep", label: "Keep it", description: "Use the submitted text.", recommended: true }
    const { reviewId } = yield* upload(request, form({ ...textItem, options: [option] }), "text with an option")
    const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/decisions`, {
      outcome: "accepted", optionId: option.id, note: "Keep the copy.",
    }))
    const detail = yield* readDetail(request, decision.id)
    expect(detail.decision.optionId).toBe(option.id)
    expect(detail.decision).toStrictEqual(decision)
  })))

it.effect("returns the original frames for a saved batch decision", () =>
  inBatchStore((folder) => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "one batch frame")
    const { id, page, shot } = yield* patchFrame(request, reviewId, "frame-01", { verdict: "ok" })
    const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
    const detail = yield* readDetail(request, decision.id)
    expect(detail.decision).toStrictEqual(decision)
    expect(detail.round.kind).toBe("batch")
    expect(detail.round.frames).toStrictEqual([{ id, page, shot }])
    expect(yield* sourceHashes(request, [shot.src])).toStrictEqual([hash(yield* picture(shot.width, 0))])
  })))

it.effect("keeps both original texts in the archived decision after a new text round", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const { reviewId } = yield* upload(request, form(textItem), "first text round")
    const decision = yield* decide(request, reviewId, "Keep the first revision.")
    const next = yield* upload(request, form({
      ...textItem, reviewId, question: "Keep the second revision?",
      before: { label: "Previous revision", text: "New text." },
      after: { label: "Second revision", text: "Another text." },
    }), "second text round")
    expect(next).toMatchObject({ reviewId, round: 2 })
    const detail = yield* readDetail(request, decision.id)
    expect(detail.decision).toStrictEqual(decision)
    expect(detail.round).toMatchObject({
      n: 1, kind: "text", question: textItem.question, before: textItem.before, after: textItem.after,
    })
  })))

it.effect("returns the declared not-found error for an unknown decision ID", () =>
  inBatchStore(() => Effect.gen(function* () {
    const { request } = yield* openQueryHttp
    const response = yield* request("/api/decisions/missing")
    expect(response.status).toBe(404)
    expect(yield* readJson(response)).toStrictEqual({ _tag: "NotFound" })
  })))
