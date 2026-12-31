import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { Effect, Schema } from "effect"
import * as Sse from "effect/encoding/Sse"
import type { DeskConnection } from "@easter-review-desk/extension-sign-in/extension-sign-in"
import { deskEndpoint } from "@easter-review-desk/extension-sign-in/desk-url"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export interface DeskChoices {
  readonly sessions: readonly string[]
  readonly issues: readonly string[]
}

export interface DeskCallbacks {
  onChoices?: (choices: DeskChoices) => void
  onError?: (failure: DeskFailure) => void
  onPreferences?: () => void
  onCredential?: (slot: string) => void
}

export async function watchDeskChoices(
  connection: DeskConnection,
  callbacks: DeskCallbacks,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const endpoint = await deskEndpoint(connection, eventsRoutes.stream, callbacks.onCredential)
  if ("failure" in endpoint) {
    if (!signal.aborted) callbacks.onError?.(endpoint.failure)
    return
  }

  if (!callbacks.onChoices && Object.keys(endpoint.headers).length === 0) return

  for (;;) {
    let failure: DeskFailure | undefined
    try {
      signal.throwIfAborted()
      failure = await readChoiceStream(endpoint.headers, endpoint.url, callbacks, signal, fetchImpl)
    } catch {
      failure = { _tag: "InvalidResponse" }
    }
    if (signal.aborted) return
    if (!failure) continue
    callbacks.onError?.(failure)
    if (failure._tag === "Unauthorized") return
    await Effect.runPromiseExit(Effect.sleep(connection.reconnectMs), { signal })
  }
}

async function readChoiceStream(
  headers: Record<string, string>,
  endpoint: string,
  { onChoices, onPreferences }: DeskCallbacks,
  signal: AbortSignal,
  fetchImpl: typeof fetch,
): Promise<DeskFailure | undefined> {
  const response = await fetchImpl(endpoint, {
    redirect: "error",
    credentials: "omit",
    headers: { ...headers, accept: "text/event-stream" },
    signal,
  }).catch(() => undefined)
  if (!response) return { _tag: "StreamUnavailable" }
  if (!response.ok || response.body === null) {
    await response.body?.cancel().catch(() => undefined)
    if (response.status === 401) return { _tag: "Unauthorized" }
    return { _tag: "StreamFailed", status: response.status }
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
      onPreferences?.()
      onChoices?.({
        sessions: parsed.state.sessions.map(({ id }) => id),
        issues: parsed.state.issues.map(({ key }) => key),
      })
    } else if (parsed.kind === "preferences") {
      onPreferences?.()
    } else if (onChoices && state.hasSnapshot && (parsed.kind === "review" || parsed.kind === "submission")) {
      state.changed = true
    }
  })
  try {
    // Only a snapshot has the complete targets after a review or assignment changes.
    while (!state.changed && !signal.aborted) {
      const chunk = await reader.read().catch(() => undefined)
      if (!chunk) return { _tag: "StreamInterrupted" }
      if (chunk.done) return { _tag: state.hasSnapshot ? "StreamInterrupted" : "MissingSnapshot" }
      const error = parser.feed(decoder.decode(chunk.value, { stream: true }))
      if (error !== undefined) return { _tag: "InvalidResponse" }
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}
