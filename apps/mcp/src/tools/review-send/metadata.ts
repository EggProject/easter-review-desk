import { Schema } from "effect"
import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { rawUploadLimit } from "@easter-review-desk-mcp/contract/http/reviews/upload-limit"
import { ReviewSendInput } from "@easter-review-desk-mcp/contract/mcp/review-send"
import { toUploadImage } from "@easter-review-desk-mcp/contract/mcp/send-media"
import { uploadMarkers } from "./markers.ts"

const decodeInput = Schema.decodeUnknownSync(ReviewSendInput)

export async function uploadMetadata(request: ReviewSendInput, sessionId: string, file?: File): Promise<UploadMeta> {
  const input = decodeInput(request)
  const { kind, title, question, issue = "", page = "", tags = [], review_id, summary } = input
  const meta: UploadMeta = {
    kind, sessionId, title, question, issueKey: issue, page, tags, reviewId: review_id, summary,
    markers: uploadMarkers(input),
    options: input.options?.map(({ shot, bundle, ...option }) => ({
      ...option,
      image: shot && toUploadImage(shot),
      bundle: bundle && {
        flavor: bundle.flavor, widths: bundle.widths,
        states: [{ label: option.label, folder: bundle.folder, entry: bundle.entry }],
      },
    })),
  }
  if ("sides" in input && input.sides !== undefined) return {
    ...meta, sides: input.sides.map(({ id, label, shots }) => ({ id, label, images: shots.map(toUploadImage) })),
  }
  switch (input.kind) {
    case "single": {
      if (file === undefined) throw new Error("An image file is required.")
      if (file.size > rawUploadLimit) throw new Error("The upload must be a ZIP.")
      const { width } = await new Bun.Image(file).metadata()
      return { ...meta, sides: [{ id: "a", label: file.name, images: [{ path: file.name, width, commit: "" }] }] }
    }
    case "video": return { ...meta, src: "src" in input ? input.src : file?.name }
    case "text": return { ...meta, before: input.before, after: input.after }
    case "variants": return { ...meta, current: input.current && toUploadImage(input.current) }
    case "batch": return { ...meta, frames: input.frames.map(({ id, page, shot }) => ({
      id, page, image: toUploadImage({ ...shot, commit: "" }),
    })) }
    case "html": {
      const { panes: [first, second], flavor, widths } = input.html
      if (first.id === second?.id) throw new Error(`Duplicate HTML pane id: ${first.id}`)
      const [a, b] = first.id === "a" ? [first, second] : [second, first]
      if (a === undefined) throw new Error("HTML pane b requires pane a.")
      const { label, folder, entry } = a
      return { ...meta, html: { flavor, widths, states: [
        { label, folder, entry },
        ...(b === undefined ? [] : [{ label: b.label, folder: b.folder, entry: b.entry }]),
      ] } }
    }
    default: return meta
  }
}
