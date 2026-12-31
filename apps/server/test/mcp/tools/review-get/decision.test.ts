import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { decodeDecision, patchFrame } from "../../../reviews/batch/requests.ts"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { asAgent, image, imageBytes, imageSide, region, textItem } from "../../../reviews/marks/samples.ts"
import { command, expectPicture, expectedCrop } from "./pictures.ts"
import { decide, post, saveMark, uploadAs } from "./seed.ts"
import { withServer } from "./server.ts"
import { decodeResult, withWire } from "./wire.ts"

const area = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
const own = { ...region, author: "user" } as const
const option = { id: "plain", label: "Plain", description: "Keep it simple.", recommended: true }

it.live("returns all three decision outcomes with exact IDs, chosen option, verbatim notes and text, video and side-image targets", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    const source = yield* imageBytes
    const crop = yield* Effect.promise(expectedCrop)
    const sideMark = { ...own, kind: "single", sideId: "a", width: 390, note: "Maradjon a keretben.", color: "red" } as const
    const passage = { side: "before", quote: "Kosár", start: 0, end: 5 } as const
    const textMark = { ...own, kind: "text", passage, note: "Röviden." } as const
    const videoMark = { ...own, kind: "video", time: 2, note: "Itt indul." } as const
    const imageNote = "  Maradjon ott.\nA keret szélén. "
    const textNote = "A szöveg így jó."
    const videoNote = "Ezt még egyszer nézd meg.\nA gomb későn jelenik meg."
    yield* uploadAs(request, "r-image", {
      ...base, kind: "single", sides: [imageSide], options: [option], markers: [asAgent(sideMark)],
    }, (meta) => form(meta, [image.path, new Blob([source], { type: "image/png" })]))
    yield* uploadAs(request, "r-text", { ...textItem, before: { label: "Before", text: "Kosár üres." } }, form)
    yield* uploadAs(request, "r-video", { ...base, kind: "video", src: "card.mp4" },
      (meta) => form(meta, ["card.mp4", new Blob(["recording fixture"], { type: "video/mp4" })]))
    yield* saveMark(request, "r-image", sideMark)
    yield* saveMark(request, "r-image", { ...sideMark, note: "A következő jelölés." })
    yield* saveMark(request, "r-text", textMark)
    yield* saveMark(request, "r-video", videoMark)
    expect((yield* decide(request, "r-image", { outcome: "accepted-with-changes", optionId: "plain", note: imageNote })).id).toBe("D-0001")
    expect((yield* decide(request, "r-text", { outcome: "accepted", note: textNote })).id).toBe("D-0002")
    expect((yield* decide(request, "r-video", { outcome: "rejected", note: videoNote })).id).toBe("D-0003")

    yield* withWire(address, folder, "new-session", async (call) => {
      const imageResult = decodeResult(await call({ review_id: "r-image" }))
      const imagePayload = imageResult.structuredContent
      const mark = "markers" in imagePayload ? imagePayload.markers[0] : undefined
      const second = "markers" in imagePayload ? imagePayload.markers[1] : undefined
      if (mark === undefined || !("cropPath" in mark) || second === undefined || !("cropPath" in second)) {
        throw new Error("Expected two side-image crops")
      }
      await expectPicture(folder, mark.cropPath, crop)
      await expectPicture(folder, second.cropPath, crop)
      expect(imageResult.content).toHaveLength(4)
      expect(imageResult.content[1]).toEqual(command(mark.cropPath))
      expect(imageResult.content[3]).toEqual(command(second.cropPath))
      for (const block of [imageResult.content[0], imageResult.content[2]]) {
        expect(block?.type).toBe("image")
        if (block?.type !== "image") throw new Error("Expected an inline image")
        expect(block.mimeType).toBe("image/png")
        expect(block.data === crop.toString("base64")).toBe(true)
      }
      expect(imagePayload).toStrictEqual({
        decisionId: "D-0001", outcome: "accepted-with-changes", optionId: "plain", note: imageNote,
        markers: [
          { n: 2, note: "Maradjon a keretben.", sideId: "a", width: 390, ...area, color: "red", cropPath: mark.cropPath },
          { n: 3, note: "A következő jelölés.", sideId: "a", width: 390, ...area, color: "red", cropPath: second.cropPath },
        ],
      })
      expect(decodeResult(await call({ review_id: "r-text" }))).toStrictEqual({ content: [], structuredContent: {
        decisionId: "D-0002", outcome: "accepted", note: textNote,
        markers: [{ n: 1, note: "Röviden.", passage: { side: "before", quote: "Kosár", start: 0, end: 5 } }],
      } })
      expect(decodeResult(await call({ review_id: "r-video" }))).toStrictEqual({ content: [], structuredContent: {
        decisionId: "D-0003", outcome: "rejected", note: videoNote,
        markers: [{ n: 1, note: "Itt indul.", time: 2 }],
      } })
    })
  })))

it.live("returns distinct picture option and batch frame targets, exact frame judgments and original crop bytes", () =>
  withServer(({ address, request, folder }) => Effect.gen(function* () {
    const source = yield* imageBytes
    const crop = yield* Effect.promise(expectedCrop)
    const frames = [
      { id: "frame-01", page: "Kosár", image },
      { id: "frame-02", page: "Fizetés", image: { ...image, path: "checkout.png" } },
    ]
    const archive = yield* zipFile(folder, frames.map(({ image }) => member(image.path, source)))
    yield* uploadAs(request, "r-batch", { ...base, kind: "batch", frames },
      (meta) => form(meta, ["frames.zip", archive]))
    yield* uploadAs(request, "r-option", { ...base, kind: "variants", options: [{ ...option, image }] },
      (meta) => form(meta, [image.path, new Blob([source], { type: "image/png" })]))
    const frameNote = "A gomb mobilon lelóg."
    yield* saveMark(request, "r-batch", { ...own, kind: "batch", frameId: "frame-01", note: "Itt vágd." })
    yield* saveMark(request, "r-option", { ...own, kind: "variants", optionId: "plain", note: "Ez a gomb." })
    yield* patchFrame(request, "r-batch", "frame-01", { verdict: "change", note: frameNote })
    yield* patchFrame(request, "r-batch", "frame-02", { verdict: "ok" })
    const batch = yield* decodeDecision(yield* post(request, reviewsRoutes.finishBatch.replace(":reviewId", "r-batch")))
    expect(batch.id).toBe("D-0001")
    expect((yield* decide(request, "r-option", { outcome: "accepted", optionId: "plain", note: "Ez marad." })).id).toBe("D-0002")

    yield* withWire(address, folder, base.sessionId, async (call) => {
      const batchResult = decodeResult(await call({ review_id: "r-batch" }))
      const optionResult = decodeResult(await call({ review_id: "r-option" }))
      const batchItem = batchResult.structuredContent
      const optionItem = optionResult.structuredContent
      const frameMark = "markers" in batchItem ? batchItem.markers[0] : undefined
      const optionMark = "markers" in optionItem ? optionItem.markers[0] : undefined
      if (frameMark === undefined || !("cropPath" in frameMark) || optionMark === undefined || !("cropPath" in optionMark)) {
        throw new Error("Expected both the batch and option crops")
      }
      await expectPicture(folder, frameMark.cropPath, crop)
      await expectPicture(folder, optionMark.cropPath, crop)
      expect(batchResult).toStrictEqual({ content: [command(frameMark.cropPath)], structuredContent: {
        decisionId: "D-0001", outcome: "accepted-with-changes", note: "Kosár, 390: A gomb mobilon lelóg.\nKosár, 390, 1. jelölés: Itt vágd.",
        markers: [{ n: 1, note: "Itt vágd.", frameId: "frame-01", ...area, cropPath: frameMark.cropPath }],
        frames: [{ id: "frame-01", page: "Kosár", verdict: "change", note: frameNote }, { id: "frame-02", page: "Fizetés", verdict: "ok" }],
      } })
      expect(optionResult).toStrictEqual({ content: [command(optionMark.cropPath)], structuredContent: {
        decisionId: "D-0002", outcome: "accepted", optionId: "plain", note: "Ez marad.",
        markers: [{ n: 1, note: "Ez a gomb.", optionId: "plain", ...area, cropPath: optionMark.cropPath }],
      } })
    })
  })))
