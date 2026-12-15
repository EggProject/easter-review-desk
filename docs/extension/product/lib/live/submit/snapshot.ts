import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { Schema } from "effect"
import * as Sse from "effect/encoding/Sse"
import type { ServerAddressStorage } from "../../config/server-address.ts"
import { deskEndpoint } from "./desk-url.ts"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export interface DeskChoices {
  readonly sessions: readonly string[]
  readonly issues: readonly string[]
}

export async function readDeskChoices(
  storage: Pick<ServerAddressStorage, "get">,
  fetchImpl: typeof fetch = fetch,
): Promise<DeskChoices> {
  const endpoint = await deskEndpoint(storage, "/api/events")
  if (endpoint === undefined) throw new Error("A Desk szerver címe nincs beállítva.")

  const controller = new AbortController()
  try {
    const response = await fetchImpl(endpoint, {
      redirect: "error",
      headers: { accept: "text/event-stream" },
      signal: controller.signal,
    })
    if (!response.ok || response.body === null) {
      throw new Error(`A Desk kiszolgáló nem válaszolt (HTTP ${String(response.status)}).`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let snapshot: DeskChoices | undefined
    const parser = Sse.makeParser((event) => {
      if (event._tag !== "Event") return
      const parsed = decodeEvent(event.data)
      if (parsed.kind === "snapshot") {
        snapshot = {
          sessions: parsed.state.sessions.map(({ id }) => id),
          issues: parsed.state.issues.map(({ key }) => key),
        }
      }
    })
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) throw new Error("A Desk eseményfolyam snapshot nélkül zárult.")
        const error = parser.feed(decoder.decode(value, { stream: true }))
        if (error !== undefined) throw error
        if (snapshot !== undefined) return snapshot
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  } finally {
    controller.abort()
  }
}
