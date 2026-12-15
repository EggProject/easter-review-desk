import type { ItemResult } from "@easter-review-desk-mcp/contract/http/tasks/results"
import type { FollowAnswer } from "@easter-review-desk-mcp/contract/mcp/tasks"
import { decisionAnswer } from "./decision.ts"

export function itemAnswer(item: typeof ItemResult.Type): FollowAnswer | Promise<FollowAnswer> {
  if (item.status === "decided") return decisionAnswer(item.decision.id)
  return { content: [], structuredContent: {
    status: item.status,
    comments: item.comments.filter(({ author }) => author === "user").map(({ text }) => text),
  } }
}
