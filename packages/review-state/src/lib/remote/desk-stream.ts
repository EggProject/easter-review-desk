import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { decodeLiveEvent } from "../snapshot-stream.ts"
import type { DeskEvent } from "../types.ts"

export type Delivery = { readonly stream: number; readonly data: unknown; readonly event: DeskEvent } & (
  | { readonly kind: "snapshot"; readonly joins: readonly string[]; readonly lost: boolean }
  | { readonly kind: "event" }
)

/**
 * Owns the event stream of the tab that leads. Every join is answered by a stream opened after it, so its
 * snapshot is newer than the request and belongs to the account signed in at that moment.
 */
export function deskStream(deliver: (delivery: Delivery) => void, reportLoss: () => void) {
  const waiting = new Set<string>()
  let current: EventSource | undefined
  let opening: EventSource | undefined
  let opened = 0
  let leading = false
  let lost = false

  function open() {
    if (!leading || opening || !navigator.onLine) return
    const source = new EventSource(eventsRoutes.stream)
    const stream = ++opened
    const joins = [...waiting]
    opening = source
    function publishSnapshot(data: unknown, event: DeskEvent, answered: readonly string[]) {
      const missed = lost
      lost = false
      deliver({ kind: "snapshot", stream, data, event, joins: answered, lost: missed })
    }
    source.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (source !== current && source !== opening) return
      try {
        const event = decodeLiveEvent(data)
        if (source === current) {
          if (event.kind === "snapshot") publishSnapshot(data, event, [])
          else deliver({ kind: "event", stream, data, event })
          return
        }
        // The stream in use keeps delivering until the next one can replace all of its state.
        if (event.kind !== "snapshot") return
        current?.close()
        current = source
        opening = undefined
        joins.forEach((join) => waiting.delete(join))
        publishSnapshot(data, event, joins)
        if (waiting.size) open()
      } catch (error) {
        console.error("Could not read the Review Desk event", error)
      }
    }
    source.onerror = () => {
      // While the stream in use still delivers, a failure of the next one loses nothing.
      if (source === current || !current) {
        lost = true
        reportLoss()
      }
      // The browser reconnects by itself unless the server refused the stream.
      if (source !== opening || source.readyState !== EventSource.CLOSED) return
      opening = undefined
      // A refused request is not repeated. Only a join that came after it opens another stream.
      if ([...waiting].some((join) => !joins.includes(join))) open()
    }
  }

  function closeStreams() {
    current?.close()
    opening?.close()
    current = undefined
    opening = undefined
  }

  return {
    lead() {
      leading = true
      open()
    },
    join(join: string) {
      waiting.add(join)
      open()
    },
    answered(joins: readonly string[]) {
      joins.forEach((join) => waiting.delete(join))
    },
    /** The leader lost its connection. If it goes before the next snapshot, this tab has to report that. */
    markLost() {
      lost = true
    },
    /** Another tab delivered a snapshot, so no loss seen here is left to report. */
    synchronized() {
      lost = false
    },
    disconnect() {
      lost = true
      closeStreams()
    },
    connect() {
      if (!current) open()
    },
    close() {
      leading = false
      waiting.clear()
      closeStreams()
    },
  }
}
