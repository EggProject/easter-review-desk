import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { Schema } from "effect"
import type { Snapshot } from "./types"

export const decodeLiveEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export function readInitialSnapshot(onSnapshot: (snapshot: Snapshot) => void) {
  const source = new EventSource(eventsRoutes.stream)
  function close() {
    source.close()
  }

  source.onmessage = ({ data }: MessageEvent<unknown>) => {
    try {
      const event = decodeLiveEvent(data)
      if (event.kind !== "snapshot") return
      close()
      onSnapshot(event.state)
    } catch (error) {
      close()
      console.error("Could not read the Review Desk snapshot", error)
    }
  }
  source.onerror = (error) => {
    close()
    console.error("Could not read the Review Desk event stream", error)
  }
  return close
}
