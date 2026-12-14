import { QueriesGroup } from "@easter-review-desk-mcp/contract/http/queries/group"
import type { DecisionsSearchInput } from "@easter-review-desk-mcp/contract/mcp/decisions-search"
import { configureServer } from "../../config/server.ts"

export function queryDecisions(args: readonly string[], { text, issue, outcome, period }: DecisionsSearchInput) {
  const filters = { text, issue, outcome, from: period?.from, to: period?.to }
  const path = QueriesGroup.endpoints.searchDecisions.path
  const send = configureServer(args, (address, init) => {
    const url = new URL(path, address)
    for (const [field, value] of Object.entries(filters)) {
      if (value !== undefined) url.searchParams.set(field, value)
    }
    return fetch(url, { ...init, redirect: "error" })
  })
  return send({ method: "GET" })
}
