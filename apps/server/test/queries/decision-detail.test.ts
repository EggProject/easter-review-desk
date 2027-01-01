import { storage } from "../../src/settings.ts"
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { noOptionLabel } from "@easter-review-desk/domain-schemas/decision"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, FileSystem, Schema } from "effect"
import { SqlClient } from "effect/sql"
import sharp from "sharp"
import { decodeDecision, patchFrame, send } from "../reviews/batch/requests.ts"
import { agentMark, batchUpload, frames, ownMark } from "../reviews/batch/samples.ts"
import { inBatchStore, openBatchStore } from "../reviews/batch/store.ts"
import { hash, member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, decide, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { changeMark } from "../reviews/marks/requests.ts"
import { asAgent, image, imageBytes, imageSide, region } from "../reviews/marks/samples.ts"
import { openQueryHttp, type QueryRequest } from "./http.ts"
import { readJson } from "./seed.ts"

const readDetail = Effect.fnUntraced(function* (request: QueryRequest, id: string) {
  const response = yield* request(`/api/decisions/${encodeURIComponent(id)}`)
  expect(response.status, id).toBe(200)
  return Schema.decodeUnknownSync(DecisionDetail)(yield* readJson(response))
})

const readInNewBun = (folder: string, id: string) => {
  const result = spawnSync(process.execPath, ["--eval", `
    import { Effect, Schema } from "effect"
    import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
    import { openBatchStore } from ${JSON.stringify(fileURLToPath(new URL("../reviews/batch/store.ts", import.meta.url)))}
    import { openQueryHttp } from ${JSON.stringify(fileURLToPath(new URL("./http.ts", import.meta.url)))}
    const [folder, id] = Schema.decodeUnknownSync(Schema.Tuple([Schema.String, Schema.String]))(
      process.argv.slice(-2))
    const result = await Effect.runPromise(openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const response = yield* request("/api/decisions/" + encodeURIComponent(id))
      if (!response.ok) throw new Error("Archived decision returned HTTP " + response.status)
      const detail = Schema.decodeUnknownSync(DecisionDetail)(yield* Effect.promise(() => response.json()))
      const crops = yield* Effect.forEach(detail.round.markers.filter(({ author }) => author === "user"), ({ picture }) => Effect.gen(function* () {
        if (picture === undefined) throw new Error("Missing archived crop")
        const crop = yield* request(picture.src)
        if (!crop.ok) throw new Error("Archived crop returned HTTP " + crop.status)
        return Buffer.from(yield* Effect.promise(() => crop.arrayBuffer())).toString("base64")
      }))
      return { detail, crops }
    })))
    console.log(JSON.stringify(result))
  `, folder, id], { encoding: "utf8" })
  expect(result.error).toBeUndefined()
  expect(result.status, result.stderr).toBe(0)
  return Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    detail: DecisionDetail, crops: Schema.Array(Schema.String),
  })))(result.stdout)
}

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
    const frame = yield* patchFrame(request, reviewId, "frame-01", { verdict: "ok" })
    const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
    const detail = yield* readDetail(request, decision.id)
    expect(detail.decision).toStrictEqual(decision)
    expect(detail.round.kind).toBe("batch")
    expect(detail.round.frames).toStrictEqual([frame])
    expect(detail.round.markers).toStrictEqual([{ ...agentMark, id: "agent-1-1" }])
    expect(detail.round.markers.filter(({ author }) => author === "user")).toStrictEqual([])
    expect(yield* sourceHashes(request, [frame.shot.src])).toStrictEqual([hash(yield* picture(frame.shot.width, 0))])
  })))

it.effect("returns all original marks and byte-identical owner crops in a new Bun process after another image round", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const original = yield* openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const a = yield* imageBytes
      const b = yield* Effect.promise(() => sharp(a).flop().png().toBuffer())
      const after = { ...image, path: "after.png" }
      const mark = { ...region, kind: "before-after", author: "user", sideId: "a", width: 390,
        note: "Keep the original spacing." } as const
      const meta = { ...base, kind: mark.kind, sides: [imageSide, { id: "b", label: "After", images: [after] }] }
      const archive = yield* zipFile(folder, [member(image.path, a), member(after.path, b)])
      const uploaded = asAgent(mark, 7)
      const { reviewId } = yield* upload(request, form({ ...meta, markers: [uploaded] }, ["images.zip", archive]), "first pair")
      const path = `${reviewId}/markers`
      const first = yield* changeMark(request, "POST", path, mark)
      const agent = yield* changeMark(request, "POST", path, { ...mark, author: "agent", note: "Agent feedback." })
      const second = yield* changeMark(request, "POST", path, { ...mark, sideId: "b", note: "Keep the other image." })
      const decision = yield* decide(request, reviewId, "Keep the original pair.")
      const next = yield* zipFile(folder, [
        member(image.path, yield* picture(390, 120)), member(after.path, yield* picture(390, 160)),
      ])
      expect(yield* upload(request, form({ ...meta, reviewId, question: "Is the new pair ready?" },
        ["images.zip", next]), "second pair")).toMatchObject({ reviewId, round: 2 })
      yield* changeMark(request, "POST", path, { ...mark, note: "A new round mark." })
      yield* decide(request, reviewId, "Keep the new pair.")
      const crops = yield* Effect.forEach([a, b], (source) =>
        Effect.promise(() => sharp(source).extract({ left: 39, top: 10, width: 117, height: 20 }).png().toBuffer()))
      return { decision, markers: [{ ...uploaded, id: "agent-1-7" }, first, agent, second], ownerMarks: [first, second], crops }
    }))

    const { detail, crops } = readInNewBun(folder, original.decision.id)
    expect(detail.decision).toStrictEqual(original.decision)
    expect(detail.round.n).toBe(1)
    expect(detail.round.markers).toStrictEqual(original.markers)
    expect(detail.round.markers.filter(({ author }) => author === "user")).toStrictEqual(original.ownerMarks)
    expect(crops.map((crop) => Buffer.from(crop, "base64"))).toStrictEqual(original.crops)
  })))

it.effect("returns the original ordered mixed frame results and notes when a later batch reuses the frame IDs", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const original = yield* openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const selected = frames.slice(0, 3).reverse()
      const assets = yield* Effect.forEach(selected, ({ image }, index) =>
        picture(image.width, index + 70).pipe(Effect.map((bytes) => member(image.path, bytes))))
      const archive = yield* zipFile(folder, assets)
      const { reviewId } = yield* upload(request, form({ ...base, kind: "batch", frames: selected },
        ["batch.zip", archive]), "original reverse-ordered batch")
      const note = "Allow more room below the label."
      yield* patchFrame(request, reviewId, "frame-02", { verdict: "change", note })
      yield* patchFrame(request, reviewId, "frame-03", { verdict: "ok" })
      const marker = yield* changeMark(request, "POST", `${reviewId}/markers`, ownMark)
      const snapshot = yield* request(`/api/reviews/${reviewId}`)
      expect(snapshot.status).toBe(200)
      const state = Schema.decodeUnknownSync(SnapshotResponse)(yield* readJson(snapshot))
      if (state.kind !== "batch") throw new Error("Missing batch snapshot")
      expect(state.frames.map(({ id, verdict, note }) => [id, verdict, note])).toStrictEqual([
        ["frame-03", "ok", undefined], ["frame-02", "change", note], ["frame-01", "change", undefined],
      ])
      const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      expect(decision.optionLabel).toBe("")
      expect(decision.note).toBe("")
      expect(decision.batch).toStrictEqual({
        ok: 1, change: 2, notes: [
          { page: "Admin page 1", width: 390, text: note },
          { page: "Admin page 1", width: 1280, mark: marker.n, text: ownMark.note },
        ],
      })
      const next = yield* zipFile(folder, yield* Effect.forEach(selected, ({ image }, index) =>
        picture(image.width, index + 140).pipe(Effect.map((bytes) => member(image.path, bytes)))))
      expect(yield* upload(request, form({ ...base, reviewId, kind: "batch", frames: [...selected].reverse() },
        ["batch.zip", next]), "second batch with the same frame IDs")).toMatchObject({ reviewId, round: 2 })
      yield* patchFrame(request, reviewId, "frame-01", { verdict: "ok" })
      yield* patchFrame(request, reviewId, "frame-02", { verdict: "ok" })
      yield* patchFrame(request, reviewId, "frame-03", { verdict: "change", note: "A later frame note." })
      yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      return { decision, frames: state.frames, marker }
    }))

    const { detail } = readInNewBun(folder, original.decision.id)
    expect(detail.decision).toStrictEqual(original.decision)
    expect(detail.decision.batch, "batch summary after restart").toEqual(original.decision.batch)
    expect(detail.round.n).toBe(1)
    expect(detail.round.frames).toStrictEqual(original.frames)
    expect(detail.round.markers).toStrictEqual([original.marker])
  })))

const StoredLabel = Schema.Array(Schema.Struct({
  outcome: Schema.String, optionId: Schema.NullOr(Schema.String), optionLabel: Schema.String,
}))

const readStoredLabel = Effect.fnUntraced(function* (decisionId: string) {
  const sql = yield* SqlClient.SqlClient
  return Schema.decodeUnknownSync(StoredLabel)(yield* sql`
    SELECT outcome, option_id AS "optionId", option_label AS "optionLabel" FROM review_decision WHERE id = ${decisionId}
  `)
})

it.effect("returns the neutral label for a legacy optionless rejection in the archived detail after a Bun restart", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const legacy = yield* openBatchStore(folder, Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const { reviewId } = yield* upload(request, form(textItem), "legacy rejection")
      const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/decisions`, {
        outcome: "rejected", note: "Old row without a label.",
      }))
      const sql = yield* SqlClient.SqlClient
      yield* sql`UPDATE review_decision SET option_label = '' WHERE id = ${decision.id}`
      expect(yield* readStoredLabel(decision.id), "legacy row").toStrictEqual([
        { outcome: "rejected", optionId: null, optionLabel: "" },
      ])
      return decision
    }))

    const { detail } = readInNewBun(folder, legacy.id)
    expect(detail.decision).toStrictEqual({ ...legacy, optionLabel: noOptionLabel })
    expect(detail.decision).not.toHaveProperty("optionId")
    expect(detail.round).toMatchObject({ n: 1, kind: "text", question: textItem.question })
    expect(yield* openBatchStore(folder, readStoredLabel(legacy.id)), "stored row after the read").toStrictEqual([
      { outcome: "rejected", optionId: null, optionLabel: "" },
    ])
  })))

for (const missing of ["frame result", "media file"] as const) {
  it.effect(`returns an error when the archived ${missing} is missing and a later batch has it`, () =>
    inBatchStore((folder) => Effect.gen(function* () {
      const { request } = yield* openQueryHttp
      const { reviewId } = yield* upload(request, yield* batchUpload(folder, 1), "first batch")
      const frame = yield* patchFrame(request, reviewId, "frame-01", { verdict: "ok" })
      const decision = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      const next = yield* batchUpload(folder, 1)
      const meta = Schema.decodeUnknownSync(Schema.fromJsonString(UploadMeta))(next.get("meta"))
      next.set("meta", JSON.stringify({ ...meta, reviewId }))
      expect(yield* upload(request, next, "second batch")).toMatchObject({ reviewId, round: 2 })
      yield* patchFrame(request, reviewId, "frame-01", { verdict: "change", note: "A later result." })
      const latest = yield* decodeDecision(yield* send(request, "POST", `${reviewId}/frames/finish`))
      if (missing === "frame result") {
        const sql = yield* SqlClient.SqlClient
        yield* sql`DELETE FROM review_frame_result WHERE review_id = ${reviewId} AND round = 1 AND frame_id = ${frame.id}`
      } else {
        const fs = yield* FileSystem.FileSystem
        yield* fs.remove(join(folder, storage.media, decodeURIComponent(frame.shot.src.slice("/api/media/".length))))
      }
      expect((yield* request(`/api/decisions/${decision.id}`)).status).toBe(500)
      expect((yield* readDetail(request, latest.id)).round.frames?.[0]?.verdict).toBe("change")
    })))
}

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
