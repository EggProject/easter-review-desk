import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { SessionReviews } from "@easter-review-desk/http-contract/queries/shapes"
import { SnapshotResponse } from "@easter-review-desk/http-contract/reviews/responses"
import { ReviewGetResult } from "@easter-review-desk/mcp-contract/review-get"
import type { ReviewGetInput } from "@easter-review-desk/mcp-contract/review-get"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { Schema, Struct } from "effect"
import { withMarkPictures } from "../../media/download/mark-pictures.ts"
import { mcpDecision } from "../decision-labels.ts"
import { decisionMark } from "./markers.ts"
import type { ReadServer } from "./server.ts"

const decodeList = Schema.decodeUnknownSync(SessionReviews)
const decodeSnapshot = Schema.decodeUnknownSync(Schema.Union(SnapshotResponse.members.map(({ fields }) => {
  const relevant = Struct.pick(fields, ["kind", "status", "comments", "decision", "markers"])
  return "frames" in fields
    ? Schema.Struct({ ...relevant, frames: fields.frames })
    : Schema.Struct({ ...relevant, frames: Schema.optionalKey(Schema.Never) })
})))
const decodeResult = Schema.decodeUnknownSync(ReviewGetResult, mcpParseOptions)

async function json(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`${new URL(response.url).pathname}: HTTP ${String(response.status)}.`)
  return response.json()
}

export async function readReviewGet(read: ReadServer, sessionId: string | undefined, { review_id }: ReviewGetInput) {
  if (review_id === undefined) {
    if (!sessionId) throw new Error("SessionIdRequired")
    const response = await read(queriesRoutes.sessionReviews.replace(":sessionId", encodeURIComponent(sessionId)))
    return decodeResult({ content: [], structuredContent: decodeList(await json(response)) })
  }
  const response = await read(reviewsRoutes.snapshot.replace(":reviewId", encodeURIComponent(review_id)))
  if (response.status === 404) throw new Error(`${review_id}: ismeretlen tétel.`)
  const snapshot = decodeSnapshot(await json(response))
  const { decision, status, comments, kind } = snapshot
  if (decision === undefined) {
    return decodeResult({ content: [], structuredContent: {
      status, comments: comments.filter(({ author }) => author === "user").map(({ text }) => text),
    } })
  }

  return withMarkPictures(read, async (download) => {
    const markers = []
    const content: ReviewGetResult["content"][number][] = []
    for (const mark of snapshot.markers) {
      if (mark.author !== "user") continue
      markers.push(await decisionMark(kind, mark, async (src) => {
        const { path, bytes } = await download(src)
        if (kind !== "batch" && kind !== "variants" && mark.anchor === undefined) {
          content.push({ type: "image", data: bytes.toString("base64"), mimeType: "image/png" })
        }
        content.push({ type: "text", text: "curl --fail --output \"$(mktemp)\" '" + path + "'" })
        return path
      }))
    }
    const { id: decisionId, outcome, optionId, note } = mcpDecision(decision)
    const batch = snapshot.frames !== undefined ? { frames: snapshot.frames.map(({ id, page, verdict, note }) =>
      ({ id, page, verdict, ...(note === undefined ? {} : { note }) })) } : {}
    return decodeResult({ content, structuredContent: {
      decisionId, outcome, ...(optionId === undefined ? {} : { optionId }), note, markers, ...batch,
    } })
  })
}
