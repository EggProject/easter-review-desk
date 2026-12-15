import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { Schema } from "effect"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export type DeskEvent = typeof LiveEvent.Type

export interface EventLog {
  readonly events: readonly DeskEvent[]
  close(): Promise<void>
}

function dataOf(frame: string): string | undefined {
  const lines = frame.split(/\r?\n/).filter((line) => line.startsWith("data:"))
  if (lines.length === 0) return undefined
  return lines.map((line) => line.slice(5).replace(/^ /, "")).join("\n")
}

export async function openEvents(serviceUrl: string): Promise<EventLog> {
  const controller = new AbortController()
  const response = await fetch(`${serviceUrl}/api/events`, {
    headers: { accept: "text/event-stream" },
    signal: controller.signal,
  })
  if (!response.ok || response.body === null) {
    throw new Error(`Could not open the event stream: HTTP ${String(response.status)}`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const events: DeskEvent[] = []
  let snapshotReceived = false
  let buffer = ""
  let openFirst: (() => void) | undefined
  let failFirst: ((reason: Error) => void) | undefined
  const first = new Promise<void>((resolve, reject) => {
    openFirst = resolve
    failFirst = reject
  })

  const reading = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        buffer += decoder.decode(value, { stream: true })
        let match = /\r?\n\r?\n/.exec(buffer)
        while (match !== null) {
          const frame = buffer.slice(0, match.index)
          buffer = buffer.slice(match.index + match[0].length)
          const data = dataOf(frame)
          if (data !== undefined) {
            const event = decodeEvent(data)
            events.push(event)
            if (event.kind === "snapshot" && !snapshotReceived) {
              snapshotReceived = true
              openFirst?.()
            }
          }
          match = /\r?\n\r?\n/.exec(buffer)
        }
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
    async close() {
      controller.abort()
      await reader.cancel().catch(() => undefined)
      await reading.catch(() => undefined)
    },
  }
}
