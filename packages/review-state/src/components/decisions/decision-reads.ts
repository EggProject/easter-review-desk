import { encodeDecisionLabels } from "@easter-review-desk/domain-schemas/decision-labels"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import {
  DecisionDetail,
  DecisionResults,
  type DecisionFilters,
} from "@easter-review-desk/http-contract/queries/shapes"
import { Schema } from "effect"
import { responseError } from "../../lib/response-error.ts"

async function read(path: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(path, { signal })
  if (!response.ok) throw await responseError(response)
  return response
}

const decodeResults = Schema.decodeUnknownSync(DecisionResults)
const decodeDetail = Schema.decodeUnknownSync(DecisionDetail)

export async function searchDecisions(
  { text, labels, issue, outcome }: DecisionFilters,
  signal: AbortSignal
) {
  const query = new URLSearchParams()
  if (text) query.set("text" satisfies keyof DecisionFilters, text)
  if (labels !== undefined) query.set("labels" satisfies keyof DecisionFilters, encodeDecisionLabels(labels))
  if (issue !== undefined) query.set("issue" satisfies keyof DecisionFilters, issue)
  if (outcome !== undefined) query.set("outcome" satisfies keyof DecisionFilters, outcome)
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
