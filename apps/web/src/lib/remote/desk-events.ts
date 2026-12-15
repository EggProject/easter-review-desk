import { decodeLiveEvent } from "../snapshot-stream"
import type { DeskEvent } from "../types"

export function subscribeDesk(onEvent: (event: DeskEvent) => void): () => void {
  let source: EventSource | undefined
  function disconnect() {
    source?.close()
    source = undefined
  }

  function connect() {
    if (source || !navigator.onLine) return
    const stream = new EventSource("/api/events")
    source = stream
    let hasSnapshot = false
    stream.onopen = () => { hasSnapshot = false }
    stream.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (source !== stream) return
      try {
        const event = decodeLiveEvent(data)
        if (event.kind === "snapshot") hasSnapshot = true
        if (hasSnapshot) onEvent(event)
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
