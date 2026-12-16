import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import type { DeskOpenInput, DeskOpenResult } from "@easter-review-desk-mcp/contract/mcp/desk-open"
import { checkServerAddress, type ServerRequest } from "../../config/server.ts"
import { openDeskWindow } from "../../window/control/open.ts"
import { windowError, type WindowOptions } from "../../window/control/protocol.ts"
import { requestServer } from "../review-get/server.ts"

const endpoint = EventsGroup.endpoints.requestRedirect

export async function deskOpen(
  options: WindowOptions, input: DeskOpenInput, request?: ServerRequest, open = openDeskWindow,
) {
  const invalidAddress = checkServerAddress(options.address)
  if (invalidAddress) return invalidAddress
  const address = new URL("/", options.address)
  if ("review_id" in input) address.searchParams.set("review", input.review_id)
  else address.searchParams.set("screen", input.screen)
  const window = await open({ ...options, address: address.href })
  if (typeof window === "object") return window
  if (window === "focused") {
    const response = await requestServer(endpoint.path, {
      method: endpoint.method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    }, request ?? ["--server", options.address])
    if (!(response instanceof Response)) return response
    await response.body?.cancel()
    if (response.status === 404 && "review_id" in input) return windowError(`${input.review_id}: a tétel nem található.`)
    if (!response.ok) return windowError(`Hiba: az átirányítás sikertelen (HTTP ${String(response.status)}).`)
  }
  return { content: [{ type: "text", text: "Megnyitva." }] } satisfies DeskOpenResult
}
