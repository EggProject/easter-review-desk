import { join } from "node:path"
import { storage } from "../../../src/settings.ts"
import { expect, it } from "@effect/vitest"
import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import { TestClock } from "effect/testing"
import { hash, member, picture, readMedia, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { webIntake } from "./http.ts"
import { base, decide, form, textItem, upload } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { readState } from "./state.ts"
import { inIntakeStore } from "./store.ts"

const summary = "a gomb 1280-on a kártyán belül van"
const note = "Keep the button inside the card at 1280."
const widths = [390, 320, 640, 1024, 1280]
const sides = [{ id: "a", label: "Before", folder: "regi" }, { id: "b", label: "After", folder: "uj" }] as const

it.effect("retains all ten side, width, path, commit and hash mappings in round one after a decided correction", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    yield* TestClock.setTime(Date.UTC(2026, 0, 3))
    const originals = yield* Effect.forEach(sides, ({ id, label, folder }, sideIndex) =>
      Effect.forEach(widths, (width, index) => Effect.gen(function* () {
        const path = `${folder}/${String(width)}.png`
        const color = 20 * sideIndex + index
        const bytes = yield* picture(width, color)
        return { side: id, label, path, width, commit: `original-${String(color)}`, hash: hash(bytes), bytes }
      })))
    const originalFiles = originals.flat()
    expect(new Set(originalFiles.map(({ hash }) => hash)).size).toBe(10)
    const original = {
      ...base, kind: "before-after",
      sides: sides.map(({ id, label }, index) => ({
        id, label, images: (originals[index] ?? []).map(({ path, width, commit }) => ({ path, width, commit })),
      })),
    } satisfies UploadMeta
    const zip = yield* zipFile(folder, originalFiles.map(({ path, bytes }) => member(path, bytes)))
    const first = yield* upload(request, form(original, ["original.zip", zip]), "ten media-only ZIP entries")
    const decision = yield* decide(request, first.reviewId, note)
    const prior = yield* readState(first.reviewId)
    expect(prior.status).toBe("waiting-agent")

    const checkOriginal = (round: typeof prior.rounds[number]) => Effect.gen(function* () {
      const mapping = yield* Effect.forEach(round.sides ?? [], (side) =>
        Effect.forEach(side.images, (image) => Effect.gen(function* () {
          const asset = yield* readMedia(join(folder, storage.media), round.media.files, image.path)
          return { ...image, side: side.id, label: side.label, hash: asset.hash, bytes: asset.bytes }
        })))
      expect(mapping.flat()).toStrictEqual(originalFiles)
      expect(round.media.files).toHaveLength(10)
      expect(round.media.pictures).toStrictEqual(originalFiles.map(({ path, width }) =>
        ({ path, measuredWidth: width, height: 24 })))
    })
    const originalRound = prior.rounds[0]
    if (originalRound === undefined) throw new Error("Missing first image round")
    yield* checkOriginal(originalRound)

    const correction = {
      ...original, reviewId: first.reviewId, question: "Is the corrected placement ready?", summary,
      sides: sides.map(({ id, label, folder }) => ({
        id, label, images: [{ path: `${folder}/1280.png`, width: 1280, commit: "corrected-code" }],
      })),
    }
    const correctedPanes = yield* Effect.forEach(sides, ({ folder }, index) => Effect.gen(function* () {
      const bytes = yield* picture(1280, 40 + index)
      return { path: `${folder}/1280.png`, bytes, hash: hash(bytes) }
    }))
    const correctedZip = yield* zipFile(folder, correctedPanes.map(({ path, bytes }) => member(path, bytes)))
    yield* TestClock.setTime(Date.UTC(2026, 0, 4))
    const answer = yield* upload(request, form(correction, ["corrected.zip", correctedZip]), "corrected image pair")
    expect(answer).toStrictEqual({
      reviewId: first.reviewId, round: 2, summary, warnings: [], earlierDecisions: [decision],
    })
    const after = yield* readState(first.reviewId)
    expect(after.status).toBe("waiting-user")
    expect(after.rounds).toHaveLength(2)
    expect(after.rounds[1]).toMatchObject({ ...correction, at: "2026-01-04T00:00:00.000Z" })
    const archived = after.rounds[0]
    if (archived === undefined) throw new Error("Missing archived image round")
    expect(archived).toStrictEqual(originalRound)
    expect(archived).toMatchObject({ question: original.question, decisionId: decision.id, note, outcome: "accepted-with-changes" })
    yield* checkOriginal(archived)
    expect(after.decisions).toStrictEqual([decision])
    for (const { path, bytes, hash } of correctedPanes) {
      expect(yield* readMedia(join(folder, storage.media), after.media.files, path)).toMatchObject({ bytes, hash })
      expect(archived.media.files.find((file) => file.path === path)?.hash).not.toBe(hash)
    }
  })))

it.effect("archives the original two HTML sources in pane order with the original question and decision", () =>
  inIntakeStore((folder) => Effect.gen(function* () {
    const request = yield* webIntake
    const states = [
      { folder: "old", entry: "main.html", label: "Before" },
      { folder: "new", entry: "card.html", label: "After" },
    ] as const
    const original = {
      ...base, kind: "html", question: "Do the two original pages match?",
      html: { flavor: "prototype", widths: [390, 1280], states },
    } satisfies UploadMeta
    const paths = states.map(({ folder, entry }) => `${folder}/${entry}`)
    const sources = paths.map((path) => Buffer.from(`<button>Original ${path}</button>`))
    const sourceHashes = sources.map(hash)
    const sendZip = (bytes: string) => zipFile(folder, paths.map((path) => member(path, Buffer.from(`<button>${bytes} ${path}</button>`))))
    const first = yield* sendZip("Original")
    const { reviewId } = yield* upload(request, form(original, ["original.zip", first]), "two original HTML sources")
    const decision = yield* decide(request, reviewId, note)
    const prior = yield* readState(reviewId)
    const second = yield* sendZip("Corrected")
    const question = "Do the revised pages align now?"
    const result = yield* upload(request, form({ ...original, reviewId, question, summary }, ["corrected.zip", second]), "two corrected HTML sources")
    expect(result).toMatchObject({ reviewId, round: 2, summary, earlierDecisions: [decision] })
    const saved = yield* readState(reviewId)
    const archived = saved.rounds[0]
    if (archived?.html === undefined) throw new Error("Missing archived HTML panes")
    expect(saved).toMatchObject({ status: "waiting-user", question, summary })
    expect(archived).toStrictEqual(prior.rounds[0])
    expect(archived).toMatchObject({ question: original.question, decisionId: decision.id, note })
    expect(archived.html.states).toStrictEqual(states)
    const assets = yield* Effect.forEach(archived.html.states, ({ folder: pane, entry }) =>
      readMedia(join(folder, storage.media), archived.media.files, `${pane}/${entry}`))
    expect(assets.map(({ bytes }) => bytes)).toStrictEqual(sources)
    expect(assets.map(({ hash }) => hash)).toStrictEqual(sourceHashes)
    expect(assets.map(({ bytes }) => hash(bytes))).toStrictEqual(sourceHashes)
    for (const path of paths) {
      const media = yield* readMedia(join(folder, storage.media), saved.media.files, path)
      expect(media.bytes).toStrictEqual(Buffer.from(`<button>Corrected ${path}</button>`))
      expect(sourceHashes).not.toContain(media.hash)
    }
  })))

it.effect("returns exactly decision-both when only one prior decision matches both issue and page", () =>
  inIntakeStore(() => Effect.gen(function* () {
    const request = yield* webIntake
    const sql = yield* SqlClient.SqlClient
    const cases = [
      ["decision-both", base.issueKey, base.page],
      ["decision-issue", base.issueKey, "Another page"],
      ["decision-page", "SHOP-102", base.page],
    ] as const
    for (const [id, issueKey, page] of cases) {
      const { reviewId } = yield* upload(request, form({ ...textItem, issueKey, page }), id)
      yield* sql`
        INSERT INTO review_decision
          (id, review_id, review_title, issue_key, session_id, outcome, option_label, note, at)
        VALUES (${id}, ${reviewId}, ${base.title}, ${issueKey}, ${base.sessionId}, 'accepted', '', '', '2026-01-03T00:00:00.000Z')
      `
    }
    const result = yield* upload(request, form(textItem), "new review with matching issue and page")
    expect(result.earlierDecisions.map(({ id }) => id)).toStrictEqual(["decision-both"])
  })))
