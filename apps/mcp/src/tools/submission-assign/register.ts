import { SubmissionsGroup } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { AssignmentRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import { mcpParseOptions, tools } from "@easter-review-desk-mcp/contract/mcp/tools"
import type { McpServer } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { configureServer, type ServerRequest } from "../../config/server.ts"
import { reportInvalidInput } from "../input-errors.ts"

const { input, result, error } = tools.submission_assign
const inputSchema = Schema.toStandardJSONSchemaV1(Schema.toStandardSchemaV1(input, { parseOptions: mcpParseOptions }))
const validAssignment = Schema.is(AssignmentRequest)
const acknowledgment = Schema.decodeUnknownSync(result)({ content: [{ type: "text", text: "Hozzárendelve." }] })
const decodeError = Schema.decodeUnknownSync(error)
const endpoint = SubmissionsGroup.endpoints.assign

function refusal(text: string) {
  const decoded = decodeError({ content: [{ type: "text", text }], isError: true })
  return { ...decoded, content: [...decoded.content] }
}

export function registerSubmissionAssign(server: McpServer, request?: ServerRequest) {
  reportInvalidInput(server, "submission_assign", inputSchema)
  server.registerTool("submission_assign", { inputSchema }, (args) => assignSubmission(args, request))
}

export async function assignSubmission({ submission_id, session_id, issue }: typeof input.Type, request?: ServerRequest) {
  const assignment = { sessionId: session_id || undefined, issueKey: issue || undefined }
  if (!validAssignment(assignment)) return refusal(`${submission_id}: munkamenet vagy issue megadása kötelező.`)
  const path = endpoint.path.replace(":submissionId", encodeURIComponent(submission_id))
  const response = await (request ?? configureServer(process.argv.slice(2)))({
    method: endpoint.method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(assignment),
  }, path)
  if (!(response instanceof Response)) return { ...response, content: [...response.content] }
  await response.body?.cancel()
  if (response.ok) return { content: [...acknowledgment.content] }
  if (response.status === 404) return refusal(`${submission_id}: a beküldés nem található.`)
  return refusal(`${submission_id}: HTTP ${String(response.status)}.`)
}
