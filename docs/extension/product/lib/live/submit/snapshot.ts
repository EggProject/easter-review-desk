import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { Schema } from "effect"
import * as Sse from "effect/encoding/Sse"
import type { ServerAddressStorage } from "../../config/server-address.ts"
import { deskEndpoint, unavailableDeskAddress } from "./desk-url.ts"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export interface DeskChoices {
  readonly sessions: readonly string[]
  readonly issues: readonly string[]
}

export async function watchDeskChoices(
  storage: Pick<ServerAddressStorage, "get">,
  onChoices: (choices: DeskChoices) => void,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const endpoint = await deskEndpoint(storage, "/api/events")
  if (endpoint === undefined) throw new Error(unavailableDeskAddress)

  for (;;) {
    if (signal.aborted) return
    const response = await fetchImpl(endpoint, {
      redirect: "error",
      headers: { accept: "text/event-stream" },
      signal,
    }).catch(() => {
      throw new Error("A Desk eseményfolyama nem érhető el.")
    })
    if (!response.ok || response.body === null) {
      await response.body?.cancel()
      throw new Error(`A Desk kiszolgáló nem válaszolt (HTTP ${String(response.status)}).`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const state = { hasSnapshot: false, changed: false }
    const parser = Sse.makeParser((event) => {
      if (event._tag !== "Event") return
      const parsed = decodeEvent(event.data)
      if (parsed.kind === "snapshot") {
        state.hasSnapshot = true
        state.changed = false
        onChoices({
          sessions: parsed.state.sessions.map(({ id }) => id),
          issues: parsed.state.issues.map(({ key }) => key),
        })
      } else if (state.hasSnapshot && (parsed.kind === "review" || parsed.kind === "submission")) {
        state.changed = true
      }
    })
    try {
      // Only a snapshot has the complete targets after a review or assignment changes.
      while (!state.changed) {
        const { done, value } = await reader.read()
        if (done) {
          throw new Error(state.hasSnapshot
            ? "A Desk eseményfolyama megszakadt."
            : "A Desk eseményfolyam snapshot nélkül zárult.")
        }
        const error = parser.feed(decoder.decode(value, { stream: true }))
        if (error !== undefined) throw error
        signal.throwIfAborted()
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  }
}
