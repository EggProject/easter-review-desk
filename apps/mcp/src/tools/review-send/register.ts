import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { readUpload } from "../../media/upload/file.ts"
import { sendUpload } from "../../media/upload/send.ts"
import { serverReader } from "../review-get/server.ts"
import { deliverReview } from "./delivery.ts"
import { uploadMetadata } from "./metadata.ts"

const { description, input, result, error } = tools.review_send
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input, { parseOptions: mcpParseOptions }))
const outputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(result.fields.structuredContent, {
  parseOptions: mcpParseOptions,
}))
const decodeResult = Schema.decodeUnknownSync(result)
const decodeError = Schema.decodeUnknownSync(error)

export function registerReviewSend(server: McpServer, address: string | undefined, request: ServerRequest) {
  const read = serverReader(request)
  server.registerTool("review_send", { description, inputSchema, outputSchema }, async (args) => {
    try {
      const sessionId = process.env.CLAUDE_CODE_SESSION_ID
      if (!sessionId) throw new Error("Hiányzik a CLAUDE_CODE_SESSION_ID környezeti változó.")
      const file = "upload" in args && args.upload !== undefined ? await readUpload(args.upload) : undefined
      const meta = await uploadMetadata(args, sessionId, file)
      const saved = await sendUpload(read, meta, file)
      const { delivery, warnings } = await deliverReview(read, saved.reviewId)
      const url = new URL("/", address)
      url.searchParams.set("review", saved.reviewId)
      const { content, structuredContent } = decodeResult({
        content: [],
        structuredContent: {
          id: saved.reviewId, url: url.href, round: saved.round, delivery,
          warnings: [...saved.warnings, ...warnings], previousDecisions: saved.earlierDecisions,
        },
      })
      return { content: [...content], structuredContent }
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause)
      const { content, isError } = decodeError({ content: [{ type: "text", text }], isError: true })
      return { content: [...content], isError }
    }
  })
}
