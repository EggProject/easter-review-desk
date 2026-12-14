import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import type { ReviewKind } from "@easter-review-desk-mcp/contract/domain/review"
import { DecisionMark } from "@easter-review-desk-mcp/contract/mcp/markers"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/tools"
import { Schema } from "effect"
import type { DownloadPicture } from "../../media/download/mark-pictures.ts"

const decodeMark = Schema.decodeUnknownSync(DecisionMark, mcpParseOptions)
const area = ({ x, y, w, h }: Pick<Marker, "x" | "y" | "w" | "h">) => ({ x, y, w, h })

export async function decisionMark(kind: ReviewKind, mark: Marker, download: DownloadPicture) {
  const { n, note, passage, time, anchor, picture, sideId, width, optionId, frameId, color } = mark
  const common = { n, note }
  if (kind === "text") return decodeMark({ ...common, passage })
  if (kind === "video") return decodeMark({ ...common, time })
  if (picture === undefined) throw new Error(`${String(n)}: a kivágott kép nem olvasható.`)

  const target = kind === "variants" ? { optionId }
    : kind === "batch" ? { frameId }
    : { sideId: kind === "html" ? sideId ?? "a" : sideId, width }
  const region = { ...common, ...area(mark), ...target, ...(color === undefined ? {} : { color }) }
  const src = await download(picture.src)
  return decodeMark(anchor === undefined
    ? { ...region, cropPath: src }
    : { ...region, anchor, width, picture: { ...area(picture), src } })
}
