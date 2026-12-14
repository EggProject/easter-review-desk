import type { DecisionFilters } from "@easter-review-desk-mcp/contract/http/queries/shapes"
import { DateTime, Effect } from "effect"
import { readDecisionRecords } from "./decision-records.ts"

const normalize = (text: string) => text.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
const epochMillis = (date: string) => DateTime.toEpochMillis(DateTime.makeUnsafe(date))

export const searchDecisions = Effect.fnUntraced(function* (filters: DecisionFilters) {
  const query = normalize(filters.text ?? "")
  const from = filters.from === undefined ? -Infinity : epochMillis(filters.from)
  const to = filters.to === undefined ? Infinity : epochMillis(filters.to)
  const records = yield* readDecisionRecords(filters)
  const decisions = records.flatMap(({ page, decision: { id, outcome, optionLabel, note, reviewTitle, at } }) => {
    const time = epochMillis(at)
    if (time < from || time > to) return []
    if (query && ![id, reviewTitle, optionLabel, note, page ?? ""].some((value) => normalize(value).includes(query))) {
      return []
    }
    return [{ id, outcome, optionLabel, note, reviewTitle, at }]
  })
  return { decisions }
})
