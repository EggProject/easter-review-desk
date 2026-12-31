import type { SaveMarkRequest, UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect } from "effect"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { asAgent, region } from "../marks/samples.ts"

export const frames = Array.from({ length: 26 }, (_, index) => {
  const id = `frame-${String(index + 1).padStart(2, "0")}`
  return {
    id, page: `Admin page ${String(Math.floor(index / 2) + 1)}`,
    image: { path: `${id}.png`, width: index % 2 === 0 ? 1280 : 390, commit: "original" },
  }
})

export const firstNote = "A Leírás mező túl széles."
export const secondNote = "A Mentés gomb mobilon lelóg."
export const ownMark = {
  ...region, kind: "batch", frameId: "frame-01", author: "user", note: "Keep the field inside the column.",
} as const satisfies SaveMarkRequest
export const agentMark = asAgent(ownMark)

export const repeatedFrames = [
  { id: "frame-01", page: "First", image: { path: "frame-01.png", width: 390.5, commit: "original" } },
  { id: "frame-02", page: "Middle", image: { path: "frame-02.png", width: 390, commit: "original" } },
  { id: "frame-01", page: "Last", image: { path: "frame-03.png", width: 0, commit: "original" } },
]

export const repeatedSummary = {
  ok: 0, change: 3,
  notes: [
    { page: "First", width: 390.5, text: firstNote },
    { page: "First", width: 390.5, mark: 2, text: ownMark.note },
    { page: "Middle", width: 390, text: secondNote },
    { page: "Last", width: 0, text: firstNote },
    { page: "Last", width: 0, mark: 2, text: ownMark.note },
  ],
}

export const batchUpload = Effect.fnUntraced(function* (folder: string, count: number = frames.length) {
  const selected = frames.slice(0, count)
  const assets = yield* Effect.forEach(selected, ({ image }, index) =>
    picture(image.width, index).pipe(Effect.map((bytes) => member(image.path, bytes))))
  const file = yield* zipFile(folder, assets)
  const meta = { ...base, kind: "batch", frames: selected, markers: [agentMark] } satisfies UploadMeta
  return form(meta, ["batch.zip", file])
})
