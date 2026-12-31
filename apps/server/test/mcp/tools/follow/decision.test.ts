import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Predicate } from "effect"
import { openBatchStore } from "../../../reviews/batch/store.ts"
import { member, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { image, imageBytes, region } from "../../../reviews/marks/samples.ts"
import { command, expectPicture, expectedCrop } from "../review-get/pictures.ts"
import { completed, working, workingPoll } from "./golden.ts"
import { startServer } from "./process.ts"
import { imageBlob, correction, note, stimuli } from "./stimuli.ts"
import { call, expectResult, poll, result, wire } from "./wire.ts"

const markNote = "Itt vágd."
const sideMark = { kind: "single", author: "user", sideId: "a", width: 390, note: markNote, ...region }
const frameMark = { kind: "batch", author: "user", frameId: "cart", note: markNote, ...region }

function cropPath(body: unknown) {
  if (!Predicate.hasProperty(body, "structuredContent") || !Predicate.hasProperty(body.structuredContent, "markers") ||
    !Array.isArray(body.structuredContent.markers)) throw new Error("Missing decision markers")
  const markers: readonly unknown[] = body.structuredContent.markers
  const mark = markers[0]
  if (!Predicate.hasProperty(mark, "cropPath") || typeof mark.cropPath !== "string") throw new Error("Missing local crop")
  return mark.cropPath
}

it.effect.each(["image", "batch"] as const)("returns the archived %s decision and original crop bytes across HTTP clients", (kind) =>
  Effect.scoped(Effect.gen(function* () {
    const id = `r-${kind}`
    const folder = yield* tempFolder
    const frames = [
      { id: "cart", page: "Kosár", image },
      { id: "checkout", page: "Fizetés", image: { ...image, path: "checkout.png" } },
    ]
    const archive = kind === "image" ? undefined : yield* openBatchStore(folder, Effect.gen(function* () {
      const source = yield* imageBytes
      const file = yield* zipFile(folder, frames.map(({ image }) => member(image.path, source)))
      return new Blob([yield* Effect.promise(() => file.arrayBuffer())], { type: "application/zip" })
    }))
    const address = yield* startServer(folder, id)
    const fixture = stimuli(address, id)
    const picture = archive ?? (yield* imageBlob)
    const submit = (minute: number, summary?: string) => archive === undefined ? fixture.image(minute, picture)
      : fixture.submit(form({ ...base, kind: "batch", reviewId: id, summary, frames }, ["frames.zip", archive]), minute)
    yield* Effect.promise(() => submit(0))

    yield* Effect.promise(async () => {
      let handle: ReturnType<typeof working> | undefined
      await wire(address, folder, "creator", async (rpc) => {
        handle = working(await call(rpc, "review_follow", id), 0)
        expectResult(await poll(rpc, handle.taskId), workingPoll(handle))
      })
      if (handle === undefined) throw new Error("Missing task handle")
      const task = handle
      const crop = await expectedCrop()
      const frameNote = "A gomb mobilon lelóg."
      const golden = (cropPath: string) => kind === "image" ? {
        content: [{ type: "image", data: crop.toString("base64"), mimeType: "image/png" }],
        structuredContent: {
          decisionId: "D-0001", outcome: "accepted-with-changes", optionId: "b", note,
          markers: [{ n: 1, note: markNote, sideId: "a", width: 390, ...region, cropPath }],
        },
      } : {
        content: [], structuredContent: {
          decisionId: "D-0001", outcome: "accepted-with-changes",
          note: `Kosár, 390: ${frameNote}\nKosár, 390, 1. jelölés: ${markNote}`,
          markers: [{ n: 1, note: markNote, frameId: "cart", ...region, cropPath }],
          frames: [{ id: "cart", page: "Kosár", verdict: "change", note: frameNote },
            { id: "checkout", page: "Fizetés", verdict: "ok" }],
        },
      }
      const checkPoll = async (response: Awaited<ReturnType<typeof poll>>) => {
        const outer = result(response)
        if (!Predicate.hasProperty(outer, "result")) throw new Error("Missing completed task result")
        const path = cropPath(outer.result)
        expectResult(response, completed(task, 3, golden(path)))
        await expectPicture(folder, path, crop)
      }
      await wire(address, folder, "reader", async (rpc) => {
        expectResult(await poll(rpc, task.taskId), workingPoll(task))
        await fixture.mark(1, kind === "image" ? sideMark : frameMark)
        if (kind === "batch") {
          await fixture.frame(2, "cart", { verdict: "change", note: frameNote })
          await fixture.frame(2, "checkout", { verdict: "ok" })
          expect(await fixture.finish(3)).toMatchObject({ id: "D-0001", outcome: "accepted-with-changes" })
        } else {
          expect(await fixture.decide(3, "accepted-with-changes")).toMatchObject({ id: "D-0001", optionId: "b" })
        }
        await checkPoll(await poll(rpc, task.taskId))
        const ordinary = await call(rpc, "review_get", id)
        const path = cropPath(result(ordinary))
        const expected = golden(path)
        expectResult(ordinary, { resultType: "complete", ...expected, content: [...expected.content, command(path)] })
        await expectPicture(folder, path, crop)
        expect(await submit(4, correction)).toMatchObject({ round: 2 })
        await checkPoll(await poll(rpc, task.taskId))
      })
    })
  })))
