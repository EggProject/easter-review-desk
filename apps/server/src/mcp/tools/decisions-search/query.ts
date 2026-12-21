import { QueriesGroup } from "@easter-review-desk/contract/http/queries/group"
import type { DecisionsSearchInput } from "@easter-review-desk/contract/mcp/decisions-search"
import type { ServerRequest } from "../../config/server.ts"

export function queryDecisions(
  { text, issue, outcome, period }: DecisionsSearchInput, request: ServerRequest,
) {
  const filters = { text, issue, outcome, from: period?.from, to: period?.to }
  const endpoint = QueriesGroup.endpoints.searchDecisions
  const params = new URLSearchParams()
  for (const [field, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(field, value)
  }
  return request({ method: endpoint.method }, params.size === 0 ? endpoint.path : `${endpoint.path}?${params.toString()}`)
}
