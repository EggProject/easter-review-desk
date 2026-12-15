import { Refused } from "@easter-review-desk-mcp/contract/http/reviews/responses"
import { ClosedTask, Task, TaskParams } from "@easter-review-desk-mcp/contract/http/tasks/tasks"
import { MissingRequiredClientCapabilityError, ProtocolError, ProtocolErrorCode } from "@modelcontextprotocol/server"
import type { McpServer, ServerContext } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { itemAnswer } from "./answer.ts"
import { acceptsTasks, taskCapabilities } from "./capability.ts"
import { taskJson, taskRequest } from "./http.ts"
import { taskMetadata } from "./metadata.ts"

const params = Schema.toStandardSchemaV1(TaskParams)
const decodeTask = Schema.decodeUnknownSync(Task)
const decodeClosed = Schema.decodeUnknownSync(ClosedTask)
const decodeRefused = Schema.decodeUnknownSync(Refused)
const taskPath = (taskId: string) => `/api/tasks/${encodeURIComponent(taskId)}`
const unknownTask = (taskId: string) => `${taskId}: ismeretlen feladat.`

function requireTasks(ctx: ServerContext) {
  if (!acceptsTasks(ctx)) throw new MissingRequiredClientCapabilityError({ requiredCapabilities: taskCapabilities })
}

async function cancelStatus(taskId: string) {
  const response = await taskRequest(`${taskPath(taskId)}/cancel`, {
    method: "POST",
    headers: { "content-type": "application/json" },
  })
  if (response.status === 409) {
    const refused = decodeRefused(await response.json())
    if (refused.reason !== "status") {
      throw new ProtocolError(ProtocolErrorCode.InternalError, `HTTP 409: ${refused.reason}`)
    }
    const current = await taskRequest(taskPath(taskId))
    return decodeClosed(await taskJson(current, unknownTask(taskId))).status
  }
  return decodeClosed(await taskJson(response, unknownTask(taskId))).status
}

export function registerTasks({ server }: McpServer) {
  server.registerCapabilities(taskCapabilities)
  server.setRequestHandler("tasks/get", { params }, async ({ taskId }, ctx) => {
    requireTasks(ctx)
    const response = await taskRequest(taskPath(taskId))
    const task = decodeTask(await taskJson(response, unknownTask(taskId)))
    const metadata = { ...taskMetadata(task), status: task.status, resultType: "complete" }
    if (task.status !== "completed") return metadata
    const result = task.result.status === "withdrawn"
      ? { content: [], structuredContent: { status: "superseded", comments: [] } }
      : await itemAnswer(task.result)
    return { ...metadata, result }
  })
  server.setRequestHandler("tasks/cancel", { params }, async ({ taskId }, ctx) => {
    requireTasks(ctx)
    return { resultType: "complete", status: await cancelStatus(taskId) }
  })
}
