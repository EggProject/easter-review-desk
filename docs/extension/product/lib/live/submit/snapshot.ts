import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { Schema } from "effect"
import type { ServerAddressStorage } from "../../config/server-address.ts"
import { deskEndpoint } from "./desk-url.ts"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(LiveEvent))

export interface DeskChoices {
  readonly sessions: readonly string[]
  readonly issues: readonly string[]
}

function dataOf(frame: string): string | undefined {
  const lines = frame.split(/\r?\n/).filter((line) => line.startsWith("data:"))
  if (lines.length === 0) return undefined
  return lines.map((line) => line.slice(5).replace(/^ /, "")).join("\n")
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
      headers: { accept: "text/event-stream" },
      signal: controller.signal,
    })
    if (!response.ok || response.body === null) {
      throw new Error(`A Desk kiszolgáló nem válaszolt (HTTP ${String(response.status)}).`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) throw new Error("A Desk eseményfolyam snapshot nélkül zárult.")
        buffer += decoder.decode(value, { stream: true })
        let match = /\r?\n\r?\n/.exec(buffer)
        while (match !== null) {
          const frame = buffer.slice(0, match.index)
          buffer = buffer.slice(match.index + match[0].length)
          const data = dataOf(frame)
          if (data !== undefined) {
            const parsed = decodeEvent(data)
            if (parsed.kind === "snapshot") {
              controller.abort()
              return {
                sessions: parsed.state.sessions.map(({ id }) => id),
                issues: parsed.state.issues.map(({ key }) => key),
              }
            }
          }
          match = /\r?\n\r?\n/.exec(buffer)
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
  } finally {
    controller.abort()
  }
}
