import { tasksRoutes } from "@easter-review-desk-mcp/contract/http/tasks/group"
import { ClosedTask, Task, TaskParams } from "@easter-review-desk-mcp/contract/http/tasks/tasks"
import { MissingRequiredClientCapabilityError } from "@modelcontextprotocol/server"
import type { McpServer, ServerContext } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import type { ServerRequest } from "../config/server.ts"
import { itemAnswer } from "./answer.ts"
import { acceptsTasks, taskCapabilities } from "./capability.ts"
import { taskJson, taskRequest } from "./http.ts"
import { taskMetadata } from "./metadata.ts"

const params = Schema.toStandardSchemaV1(TaskParams)
const decodeTask = Schema.decodeUnknownSync(Task)
const decodeClosed = Schema.decodeUnknownSync(ClosedTask)
const taskPath = (taskId: string) => tasksRoutes.read.replace(":taskId", encodeURIComponent(taskId))
const unknownTask = (taskId: string) => `${taskId}: ismeretlen feladat.`

function requireTasks(ctx: ServerContext) {
  if (!acceptsTasks(ctx)) throw new MissingRequiredClientCapabilityError({ requiredCapabilities: taskCapabilities })
}

async function cancelTask(taskId: string, request: ServerRequest) {
  const response = await taskRequest(request, tasksRoutes.cancel.replace(":taskId", encodeURIComponent(taskId)), {
    method: "POST",
    headers: { "content-type": "application/json" },
  })
  const closed = response.status === 409 ? await taskRequest(request, taskPath(taskId)) : response
  decodeClosed(await taskJson(closed, unknownTask(taskId)))
}

export function registerTasks({ server }: McpServer, request: ServerRequest) {
  server.registerCapabilities(taskCapabilities)
  server.setRequestHandler("tasks/get", { params }, async ({ taskId }, ctx) => {
    requireTasks(ctx)
    const response = await taskRequest(request, taskPath(taskId))
    const task = decodeTask(await taskJson(response, unknownTask(taskId)))
    const metadata = { ...taskMetadata(task), status: task.status, resultType: "complete" }
    if (task.status !== "completed") return metadata
    const result = task.result.status === "withdrawn"
      ? { content: [], structuredContent: { status: "superseded", comments: [] } }
      : await itemAnswer(task.result, request)
    return { ...metadata, result }
  })
  server.setRequestHandler("tasks/cancel", { params }, async ({ taskId }, ctx) => {
    requireTasks(ctx)
    await cancelTask(taskId, request)
    return { resultType: "complete" }
  })
}
