import { deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { Schema } from "effect"
import * as Sse from "effect/encoding/Sse"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export type DeskEvent = typeof LiveEvent.Type

export interface EventLog {
  readonly events: readonly DeskEvent[]
  received(count: number): Promise<void>
  close(): Promise<void>
}

export async function openEvents(serviceUrl: string): Promise<EventLog> {
  const controller = new AbortController()
  const response = await deskFetch(`${serviceUrl}${eventsRoutes.stream}`, {
    headers: { accept: "text/event-stream" },
    signal: controller.signal,
  })
  if (!response.ok || response.body === null) {
    throw new Error(`Could not open the event stream: HTTP ${String(response.status)}`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const events: DeskEvent[] = []
  let next = Promise.withResolvers<undefined>()
  let snapshotReceived = false
  let openFirst: (() => void) | undefined
  let failFirst: ((reason: Error) => void) | undefined
  const first = new Promise<void>((resolve, reject) => {
    openFirst = resolve
    failFirst = reject
  })
  const parser = Sse.makeParser((frame) => {
    if (frame._tag !== "Event") return
    const event = decodeEvent(frame.data)
    events.push(event)
    next.resolve(undefined)
    next = Promise.withResolvers<undefined>()
    if (event.kind === "snapshot" && !snapshotReceived) {
      snapshotReceived = true
      openFirst?.()
    }
  })

  const reading = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        const error = parser.feed(decoder.decode(value, { stream: true }))
        if (error !== undefined) throw error
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        failFirst?.(error instanceof Error ? error : new Error(String(error)))
      }
    }
  })()

  await Promise.race([
    first,
    reading.then(() => {
      if (!snapshotReceived) throw new Error("The event stream closed before its snapshot.")
    }),
  ])

  return {
    events,
    async received(count) {
      while (events.length < count) await Promise.race([next.promise, reading.then(() => {
        throw new Error("Event stream ended before the expected event")
      })])
    },
    async close() {
      controller.abort()
      await reader.cancel().catch(() => undefined)
      await reading.catch(() => undefined)
    },
  }
}
