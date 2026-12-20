import { TASK_POLL_INTERVAL_MS } from "@easter-review-desk-mcp/contract/http/tasks/tasks"
import { Predicate } from "effect"
import { instant, title } from "./stimuli.ts"
import { expectResult, result } from "./wire.ts"

type Response = Parameters<typeof expectResult>[0]

export function working(response: Response, minute: number) {
  const body = result(response)
  if (!Predicate.hasProperty(body, "taskId") || typeof body.taskId !== "string" || body.taskId.length === 0) {
    throw new Error("Missing task ID")
  }
  const { taskId } = body
  const golden = {
    taskId, resultType: "task", status: "working", statusMessage: title,
    createdAt: instant(minute), lastUpdatedAt: instant(minute), ttlMs: null, pollIntervalMs: TASK_POLL_INTERVAL_MS,
  }
  expectResult(response, golden)
  return golden
}

export const workingPoll = (task: ReturnType<typeof working>) => ({ ...task, resultType: "complete" })

export const completed = (task: ReturnType<typeof working>, minute: number, result: object) =>
  ({ ...task, resultType: "complete", status: "completed", lastUpdatedAt: instant(minute), result })

export const cancelled = (task: ReturnType<typeof working>, minute: number) =>
  ({ ...task, resultType: "complete", status: "cancelled", lastUpdatedAt: instant(minute) })
