import { tasksRoutes } from "@easter-review-desk-mcp/contract/http/tasks/group"
import { FollowResponse } from "@easter-review-desk-mcp/contract/http/tasks/tasks"
import { tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { itemAnswer } from "../../tasks/answer.ts"
import { acceptsTasks } from "../../tasks/capability.ts"
import { taskJson, taskRequest } from "../../tasks/http.ts"
import { taskMetadata } from "../../tasks/metadata.ts"
import { readReviewGet } from "../review-get/read.ts"
import { serverReader } from "../review-get/server.ts"

const { input, error } = tools.review_follow
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input))
const decodeInput = Schema.decodeUnknownSync(input)
const decodeFollow = Schema.decodeUnknownSync(FollowResponse)
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewFollow(mcp: McpServer, serverRequest: ServerRequest) {
  const read = serverReader(serverRequest)
  mcp.registerTool("review_follow", { inputSchema }, async ({ review_id }) => {
    const { content, structuredContent } = await readReviewGet(read, undefined, { review_id })
    return { content: [...content], structuredContent }
  })

  // The SDK validates ordinary tool results before encoding. The extension supplies its own result variant.
  mcp.server.use("tools/call", async (request, ctx, next) => {
    if (request.params?.name !== "review_follow" || !acceptsTasks(ctx)) return next(request, ctx)
    try {
      const { review_id } = decodeInput(request.params.arguments)
      const response = await taskRequest(serverRequest, tasksRoutes.follow, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reviewId: review_id }),
      })
      const result = decodeFollow(await taskJson(response, `${review_id}: ismeretlen tétel.`))
      if (result.status === "working") return { ...taskMetadata(result), status: result.status, resultType: "task" }
      if (result.status === "withdrawn") return { content: [], structuredContent: result }
      if (result.status === "stopped") throw new Error(`${review_id}: a követés leállt.`)
      return await itemAnswer(result, serverRequest)
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause)
      return decodeError({ content: [{ type: "text", text }], isError: true })
    }
  })
}
