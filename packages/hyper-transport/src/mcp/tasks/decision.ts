import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { DecisionDetail } from "@easter-review-desk/http-contract/queries/shapes"
import { FollowAnswer } from "@easter-review-desk/mcp-contract/tasks"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { Schema } from "effect"
import type { ServerRequest } from "../config/server.ts"
import { withMarkPictures } from "../media/download/mark-pictures.ts"
import { mcpDecision } from "../tools/decision-labels.ts"
import { decisionMark } from "../tools/review-get/markers.ts"
import { serverReader } from "../tools/review-get/server.ts"
import { taskJson } from "./http.ts"

const decodeDetail = Schema.decodeUnknownSync(DecisionDetail)
const decodeAnswer = Schema.decodeUnknownSync(FollowAnswer, mcpParseOptions)

export async function decisionAnswer(id: string, request: ServerRequest) {
  const read = serverReader(request)
  const response = await read(queriesRoutes.decisionDetail.replace(":decisionId", encodeURIComponent(id)))
  const { decision, round } = decodeDetail(await taskJson(response, `${id}: ismeretlen döntés.`))
  const { kind } = round
  return withMarkPictures(read, async (download) => {
    const content: FollowAnswer["content"][number][] = []
    const markers = []
    for (const mark of round.markers) {
      if (mark.author !== "user") continue
      markers.push(await decisionMark(kind, mark, async (src) => {
        const { path, bytes } = await download(src)
        if (kind !== "batch" && kind !== "variants" && mark.anchor === undefined) {
          content.push({ type: "image", data: bytes.toString("base64"), mimeType: "image/png" })
        }
        return path
      }))
    }
    const { outcome, optionId, note } = mcpDecision(decision)
    const frames = round.frames?.map(({ id: frameId, page, verdict, note: frameNote }) =>
      ({ id: frameId, page, verdict, ...(frameNote === undefined ? {} : { note: frameNote }) }))
    return decodeAnswer({ content, structuredContent: {
      decisionId: id, outcome, note, markers, ...(optionId === undefined ? {} : { optionId }),
      ...(frames === undefined ? {} : { frames }),
    } })
  })
}
