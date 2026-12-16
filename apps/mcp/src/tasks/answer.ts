import type { ItemResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import type { FollowAnswer } from "@easter-review-desk-mcp/contract/mcp/tasks"
import type { ServerRequest } from "../config/server.ts"
import { decisionAnswer } from "./decision.ts"

export function itemAnswer(item: typeof ItemResult.Type, request: ServerRequest): FollowAnswer | Promise<FollowAnswer> {
  if (item.status === "decided") return decisionAnswer(item.decision.id, request)
  return { content: [], structuredContent: {
    status: item.status,
    comments: item.comments.filter(({ author }) => author === "user").map(({ text }) => text),
  } }
}
