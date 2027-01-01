import { encodeDecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { QueriesGroup } from "@easter-review-desk/http-contract/queries/group"
import type { DecisionsSearchInput } from "@easter-review-desk/mcp-contract/decisions-search"
import type { ServerRequest } from "../../config/server.ts"
import { labels } from "../decision-labels.ts"

export function queryDecisions(
  { text, issue, outcome, period }: DecisionsSearchInput, request: ServerRequest,
) {
  const filters = { text, issue, outcome, from: period?.from, to: period?.to }
  const endpoint = QueriesGroup.endpoints.searchDecisions
  const params = new URLSearchParams()
  for (const [field, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(field, value)
  }
  params.set("labels", encodeDecisionLabels(labels))
  return request({ method: endpoint.method }, `${endpoint.path}?${params.toString()}`)
}
