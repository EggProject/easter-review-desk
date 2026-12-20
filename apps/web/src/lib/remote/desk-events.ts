import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { decodeLiveEvent } from "../snapshot-stream"
import type { DeskEvent } from "../types"

const reconnectListeners = new Set<() => void>()

export function subscribeReconnectSnapshots(listener: () => void): () => void {
  reconnectListeners.add(listener)
  return () => {
    reconnectListeners.delete(listener)
  }
}

export function subscribeDesk(onEvent: (event: DeskEvent, reconnected: boolean) => void): () => void {
  let source: EventSource | undefined
  let hasReceivedSnapshot = false
  function disconnect() {
    source?.close()
    source = undefined
  }

  function connect() {
    if (source || !navigator.onLine) return
    const stream = new EventSource(eventsRoutes.stream)
    source = stream
    let hasSnapshot = false
    stream.onopen = () => { hasSnapshot = false }
    stream.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (source !== stream) return
      try {
        const event = decodeLiveEvent(data)
        const startsConnection = event.kind === "snapshot" && !hasSnapshot
        const reconnected = startsConnection && hasReceivedSnapshot
        if (startsConnection) {
          hasSnapshot = true
          hasReceivedSnapshot = true
        }
        if (hasSnapshot) onEvent(event, reconnected)
        if (reconnected) {
          reconnectListeners.forEach((listener) => {
            listener()
          })
        }
      } catch (error) {
        console.error("Could not read the Review Desk event", error)
      }
    }
  }

  window.addEventListener("offline", disconnect)
  window.addEventListener("online", connect)
  connect()
  return () => {
    disconnect()
    window.removeEventListener("offline", disconnect)
    window.removeEventListener("online", connect)
  }
}
