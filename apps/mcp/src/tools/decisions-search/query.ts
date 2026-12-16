import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import type { DecisionsSearchInput } from "@easter-review-desk-mcp/contract/mcp/decisions-search"
import type { ServerRequest } from "../../config/server.ts"

export function queryDecisions(
  { text, issue, outcome, period }: DecisionsSearchInput, request: ServerRequest,
) {
  const filters = { text, issue, outcome, from: period?.from, to: period?.to }
  const endpoint = QueriesGroup.endpoints.searchDecisions
  const query = new URLSearchParams()
  for (const [field, value] of Object.entries(filters)) {
    if (value !== undefined) query.set(field, value)
  }
  return request({ method: endpoint.method }, query.size === 0 ? endpoint.path : `${endpoint.path}?${query.toString()}`)
}
