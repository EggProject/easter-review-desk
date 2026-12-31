import { mcpParseOptions, tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../../config/server.ts"
import { withMarkPictures } from "../../media/download/mark-pictures.ts"
import { reportInvalidInput } from "../input-errors.ts"
import { serverReader } from "../review-get/server.ts"
import { readSubmissions } from "./snapshot.ts"

const { input, result, error } = tools.submissions_list
const payload = result.fields.structuredContent
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input, { parseOptions: mcpParseOptions }))
const outputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(payload, { parseOptions: mcpParseOptions }))
const decodePayload = Schema.decodeUnknownSync(payload, mcpParseOptions)
const decodeError = Schema.decodeUnknownSync(error)

export function registerSubmissionsList(server: McpServer, request: ServerRequest) {
  const read = serverReader(request)
  reportInvalidInput(server, "submissions_list", inputSchema)
  server.registerTool("submissions_list", { inputSchema, outputSchema }, async ({ session_id, issue }) => {
    try {
      const rows = (await readSubmissions(read)).filter(({ sessionId, issueKey }) =>
        (session_id === undefined || sessionId === session_id) && (issue === undefined || issueKey === issue))
      const structuredContent = await withMarkPictures(read, async (download) => {
        const submissions = []
        for (const { marks, ...row } of rows) {
          const localMarks = []
          for (const { picture, ...mark } of marks) {
            localMarks.push({ ...mark, picture: { src: (await download(picture.src)).path } })
          }
          submissions.push({ ...row, marks: localMarks })
        }
        return decodePayload({ submissions })
      })
      return { content: [], structuredContent }
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause)
      const refusal = decodeError({ content: [{ type: "text", text }], isError: true })
      return { ...refusal, content: [...refusal.content] }
    }
  })
}
