import type { Task } from "@easter-review-desk-mcp/contract/http/tasks/tasks"

export function taskMetadata({ taskId, title, createdAt, lastUpdatedAt, expiresAt, pollInterval }: typeof Task.Type) {
  return { taskId, statusMessage: title, createdAt, lastUpdatedAt, ttlMs: expiresAt, pollIntervalMs: pollInterval }
}
