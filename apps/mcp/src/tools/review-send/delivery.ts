import { ArrivalOutcome } from "@easter-review-desk-mcp/contract/http/events/arrival"
import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { Schema } from "effect"
import { openDeskWindowIfAbsent } from "../../window/control/open.ts"
import type { WindowOptions } from "../../window/control/protocol.ts"
import type { ReadServer } from "../review-get/server.ts"

const endpoint = EventsGroup.endpoints.getArrivalOutcome
const decode = Schema.decodeUnknownSync(ArrivalOutcome)

export async function deliverReview(
  read: ReadServer, options: WindowOptions, id: string, open = openDeskWindowIfAbsent,
) {
  const address = new URL("/", options.address)
  address.searchParams.set("review", id)
  const window = await open({ ...options, address: address.href })
  if (window === "opened") return { delivery: "opened" as const, warnings: [] }

  const warnings = window === "already-open" ? [] : window.content.map(({ text }) => text)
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
