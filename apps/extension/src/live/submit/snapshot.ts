import { keyHeaders } from "../../config/key.ts"
import { eventsRoutes } from "@easter-review-desk/contract/http/events/group"
import { config } from "../../config/settings.ts"
import { LiveEvent } from "@easter-review-desk/contract/http/events/events"
import { Effect, Schema } from "effect"
import * as Sse from "effect/encoding/Sse"
import type { ServerAddressStorage } from "../../config/server-address.ts"
import { deskEndpoint, unavailableDeskAddress } from "./desk-url.ts"

class Unauthorized extends Error {}

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))
const unavailableStream = "A Desk eseményfolyama nem érhető el."
const interruptedStream = "A Desk eseményfolyama megszakadt."

export interface DeskChoices {
  readonly sessions: readonly string[]
  readonly issues: readonly string[]
}

export async function watchDeskChoices(
  storage: Pick<ServerAddressStorage, "get">,
  callbacks: { onChoices: (choices: DeskChoices) => void; onError: (message: string) => void },
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const endpoint = await deskEndpoint(storage, eventsRoutes.stream)
  if (endpoint === undefined) {
    if (!signal.aborted) callbacks.onError(unavailableDeskAddress)
    return
  }

  for (;;) {
    try {
      signal.throwIfAborted()
      await readChoiceStream(await keyHeaders(storage, endpoint), endpoint, callbacks.onChoices, signal, fetchImpl)
    } catch (error) {
      if (signal.aborted) return
      callbacks.onError(error instanceof Error ? error.message : String(error))
      if (error instanceof Unauthorized) return
      await Effect.runPromiseExit(Effect.sleep(config.reconnectMs), { signal })
    }
  }
}

async function readChoiceStream(
  headers: Record<string, string>,
  endpoint: string,
  onChoices: (choices: DeskChoices) => void,
  signal: AbortSignal,
  fetchImpl: typeof fetch,
): Promise<void> {
  const response = await fetchImpl(endpoint, {
    redirect: "error",
    credentials: "omit",
    headers: { ...headers, accept: "text/event-stream" },
    signal,
  }).catch(() => {
    throw new Error(unavailableStream)
  })
  if (!response.ok || response.body === null) {
    await response.body?.cancel()
    if (response.status === 401) throw new Unauthorized("Hiányzó vagy érvénytelen API-kulcs (HTTP 401).")
    throw new Error(`A Desk kiszolgáló nem válaszolt (HTTP ${String(response.status)}).`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const state = { hasSnapshot: false, changed: false }
  const parser = Sse.makeParser((event) => {
    if (signal.aborted || event._tag !== "Event") return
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
    while (!state.changed && !signal.aborted) {
      const { done, value } = await reader.read().catch(() => { throw new Error(interruptedStream) })
      if (done) throw new Error(state.hasSnapshot ? interruptedStream : "A Desk eseményfolyam snapshot nélkül zárult.")
      const error = parser.feed(decoder.decode(value, { stream: true }))
      if (error !== undefined) throw error
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}
