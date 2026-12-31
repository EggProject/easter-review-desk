import { mcpParseOptions, tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { FileInfo } from "../../media/transfers.ts"
import { requireSession, sessionError } from "../../session/register.ts"
import { sendUpload } from "../../media/upload/send.ts"
import { mcpDecision } from "../decision-labels.ts"
import { serverReader } from "../review-get/server.ts"
import { deliverReview } from "./delivery.ts"
import { uploadMetadata } from "./metadata.ts"

const { input, result, error } = tools.review_send
const session = { session_id: Schema.optionalKey(Schema.String) }
const payload = Schema.Union([Schema.Struct({ ...session, file: FileInfo }), Schema.Struct({ ...session, review: input })])
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(payload, { parseOptions: mcpParseOptions }))
const output = Schema.Union([result.fields.structuredContent, Schema.Struct({
  status: Schema.Literal("upload_required"), url: Schema.String, curl: Schema.String, expiresAt: Schema.String,
})])
const outputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(output, { parseOptions: mcpParseOptions }))
const description = "Request an upload with file metadata or save a review using the PUT response as review.upload. " +
  tools.review_send.description
const decodeResult = Schema.decodeUnknownSync(result)
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewSend(server: McpServer, address: string | undefined, request: ServerRequest) {
  const read = serverReader(request)
  server.registerTool("review_send", { description, inputSchema, outputSchema }, async (args) => {
    try {
      const sessionId = await requireSession(request, args.session_id)
      if ("file" in args) {
        const structuredContent = await request.files.issue(args.file, sessionId)
        return { content: [{ type: "text", text: structuredContent.curl }], structuredContent }
      }
      const { review } = args
      const file = "upload" in review && review.upload !== undefined ? request.files.take(review.upload, sessionId) : undefined
      const meta = await uploadMetadata(review, sessionId, file)
      const saved = await sendUpload(read, meta, file)
      const { delivery, warnings } = await deliverReview(read, saved.reviewId)
      const url = new URL("/", address)
      url.searchParams.set("review", saved.reviewId)
      const { content, structuredContent } = decodeResult({
        content: [],
        structuredContent: {
          id: saved.reviewId, url: url.href, round: saved.round, delivery,
          warnings: [...saved.warnings, ...warnings], previousDecisions: saved.earlierDecisions.map(mcpDecision),
        },
      })
      return { content: [...content], structuredContent }
    } catch (cause) {
      const failure = sessionError(cause)
      if (failure) return failure
      const text = cause instanceof Error ? cause.message : String(cause)
      const { content, isError } = decodeError({ content: [{ type: "text", text }], isError: true })
      return { content: [...content], isError }
    }
  })
}
