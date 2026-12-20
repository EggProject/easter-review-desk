import { queriesRoutes } from "@easter-review-desk-mcp/contract/http/queries/group"
import {
  DecisionDetail,
  DecisionResults,
  type DecisionFilters,
} from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { Schema } from "effect"

const decodeError = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  message: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
})))

async function read(path: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(path, { signal })
  if (!response.ok) {
    const body = (await response.text()).trim()
    const error = decodeError(body)
    const message = error._tag === "Some" ? error.value.message ?? error.value.reason : undefined
    throw new Error(message || body || response.statusText || String(response.status))
  }
  return response
}

const decodeResults = Schema.decodeUnknownSync(DecisionResults)
const decodeDetail = Schema.decodeUnknownSync(DecisionDetail)

export async function searchDecisions(
  { text, issue, outcome }: DecisionFilters,
  signal: AbortSignal
) {
  const query = new URLSearchParams()
  if (text) query.set("text", text)
  if (issue !== undefined) query.set("issue", issue)
  if (outcome !== undefined) query.set("outcome", outcome)
  const response = await read(`${queriesRoutes.searchDecisions}?${query}`, signal)
  const { decisions } = decodeResults(await response.json())
  return decisions
}

export async function readDecisionDetail(decisionId: string, signal: AbortSignal) {
  const response = await read(queriesRoutes.decisionDetail.replace(":decisionId", encodeURIComponent(decisionId)), signal)
  return decodeDetail(await response.json())
}

export async function readDecisionMedia(src: string, signal: AbortSignal) {
  const response = await read(src, signal)
  return response.arrayBuffer()
}
