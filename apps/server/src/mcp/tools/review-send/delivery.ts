import { ArrivalOutcome } from "@easter-review-desk/contract/http/events/arrival"
import { EventsGroup } from "@easter-review-desk/contract/http/events/group"
import { Schema } from "effect"
import type { ReadServer } from "../review-get/server.ts"

const endpoint = EventsGroup.endpoints.getArrivalOutcome
const decode = Schema.decodeUnknownSync(ArrivalOutcome)

export async function deliverReview(read: (...args: Parameters<ReadServer>) => ReturnType<ReadServer>, id: string) {
  const warnings: Array<string> = []
  try {
    const response = await read(endpoint.path.replace(":reviewId", encodeURIComponent(id)), { method: endpoint.method })
    if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
    const outcome = decode(await response.json())
    if (outcome.reviewId !== id) throw new Error("Az értesítés másik tételhez tartozik.")
    if (outcome.notified) return { delivery: "notified" as const, warnings }
    warnings.push(outcome.reason)
  } catch (cause) {
    warnings.push(`Az értesítés eredménye nem érhető el. ${cause instanceof Error ? cause.message : String(cause)}`)
  }
  return { delivery: "neither" as const, warnings }
}
