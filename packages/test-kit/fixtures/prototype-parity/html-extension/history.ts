import { parity, pngSize } from "../../../browser/prototype-parity/config.ts"
import type { Review } from "@easter-review-desk-mcp/contract/domain/review"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { file, sha256, type UploadFile } from "../../../browser/app-routes/api.ts"
import { queueUploads } from "../shell-navigation/uploads.ts"

// Issue lines 194 and 198: the two-state HTML item of the prototype, decided in its first round, then sent again.
export const historyKey = "r-cart-old-new-html"
export const firstDecision = { option: "Elfogadom az újat", note: "Az első kör kosara rendben.", button: "Elfogadom" } as const
export const secondQuestion = "Elfogadod a második kör kosár oldalát?"
export const secondUploadAt = "2026-12-11T20:35:00.000Z"
// Advisor run117: the 70vh panes need this height for both stacked states to share one viewport picture.
export const stackedScene = { viewport: parity.stacked, png: pngSize(parity.stacked) } as const

export interface Round {
  readonly meta: UploadMeta
  readonly files: readonly UploadFile[]
}

export interface FrameSource {
  readonly title: string
  readonly path: string
  readonly hash: string
}

const heading = "<h1>Kosár</h1>"

function entries(meta: UploadMeta) {
  if (!meta.html) throw new Error(`${historyKey} uploads no HTML states`)
  return meta.html.states.map(({ label, folder, entry }) => ({ label, name: folder === "" ? entry : `${folder}/${entry}` }))
}

export async function firstRound(reviews: readonly Review[]): Promise<Round> {
  const [upload] = await queueUploads(reviews.filter(({ id }) => id === historyKey))
  if (!upload) throw new Error(`Missing prototype item ${historyKey}`)
  return upload
}

// Both states get a new heading, so each second-round source differs from both first-round sources.
export function secondRound({ meta, files }: Round, reviewId: string): Round {
  const names = new Set(entries(meta).map(({ name }) => name))
  return {
    meta: { ...meta, reviewId, question: secondQuestion },
    files: files.map((item) => {
      if (!names.has(item.name)) return item
      const text = Buffer.from(item.bytes).toString("utf8")
      if (!text.includes(heading)) throw new Error(`${item.name} has no ${heading}`)
      return file(item.name, Buffer.from(text.replace(heading, "<h1>Kosár, második kör</h1>")), item.type)
    }),
  }
}

// The sources each pane frame has to load, in the original pane order.
export function frameSources({ meta, files }: Round, reviewId: string, round: number): FrameSource[] {
  return entries(meta).map(({ label, name }) => {
    const source = files.find((item) => item.name === name)
    if (!source) throw new Error(`Missing entry ${name}`)
    return { title: label, path: `/html/${encodeURIComponent(reviewId)}/${String(round)}/${name}`, hash: sha256(source.bytes) }
  })
}
