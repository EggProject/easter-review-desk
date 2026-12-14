import type { SaveMarkRequest, UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect } from "effect"
import { member, picture, zipFile } from "../intake/assets.ts"
import { base, form } from "../intake/requests.ts"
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

export const batchUpload = Effect.fnUntraced(function* (folder: string, count: number = frames.length) {
  const selected = frames.slice(0, count)
  const assets = yield* Effect.forEach(selected, ({ image }, index) =>
    picture(image.width, index).pipe(Effect.map((bytes) => member(image.path, bytes))))
  const file = yield* zipFile(folder, assets)
  const meta = { ...base, kind: "batch", frames: selected, markers: [agentMark] } satisfies UploadMeta
  return form(meta, ["batch.zip", file])
})
