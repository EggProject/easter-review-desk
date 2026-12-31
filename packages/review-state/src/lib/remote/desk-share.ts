import { Schema } from "effect"
import type { Delivery, deskStream } from "./desk-stream.ts"

// The path of the built module carries its checksum, so tabs of two builds never exchange messages.
const sharedName = import.meta.url

const Message = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("join"), join: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("snapshot"), stream: Schema.String, data: Schema.Unknown,
    joins: Schema.Array(Schema.String), lost: Schema.Boolean,
  }),
  Schema.Struct({ kind: Schema.Literal("event"), stream: Schema.String, data: Schema.Unknown }),
  Schema.Struct({ kind: Schema.Literal("lost") }),
])
const decodeMessage = Schema.decodeUnknownSync(Message)

/**
 * Makes one tab of this browser the leader. The tab holding the lock owns the stream and passes it on;
 * the others wait for the lock, which the browser gives to the next one when the leader goes away.
 */
export function shareDeskStream(
  stream: ReturnType<typeof deskStream>,
  receive: (data: unknown, lost: boolean) => void,
) {
  const tab = crypto.randomUUID()
  const channel = new BroadcastChannel(sharedName)
  const request = new AbortController()
  const held = new Promise<undefined>((resolve) => {
    request.signal.addEventListener("abort", () => { resolve(undefined) }, { once: true })
  })
  let leading = false
  let followed: string | undefined

  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    try {
      const message = decodeMessage(data)
      if (message.kind === "join") {
        stream.join(message.join)
        return
      }
      if (message.kind === "lost") {
        // Also in a new leader: the lock can arrive before the last message of the old one.
        stream.markLost()
        return
      }
      if (leading) return
      if (message.kind === "snapshot") {
        stream.answered(message.joins)
        // Until a snapshot answers this tab, the channel may still carry an older account's stream.
        if (followed === undefined && !message.joins.includes(tab)) return
        followed = message.stream
        stream.synchronized()
        receive(message.data, message.lost)
      } else if (message.stream === followed) receive(message.data, false)
    } catch (error) {
      console.error("Could not read the Review Desk event", error)
    }
  }
  stream.join(tab)
  navigator.locks.request(sharedName, { signal: request.signal }, () => {
    if (request.signal.aborted) return
    leading = true
    stream.lead()
    return held
  }).catch((error: unknown) => {
    if (!request.signal.aborted) console.error("Could not read the Review Desk event stream", error)
  })
  // Asking comes after listening and after the lock request: the tab has its listener for the answer, and
  // every tab that can lead before this one is already listening for the question.
  channel.postMessage({ kind: "join", join: tab } satisfies typeof Message.Type)

  return {
    publish(delivery: Delivery) {
      const message = { stream: `${tab} ${String(delivery.stream)}`, data: delivery.data }
      channel.postMessage((delivery.kind === "snapshot"
        ? { ...message, kind: "snapshot", joins: delivery.joins, lost: delivery.lost }
        : { ...message, kind: "event" }) satisfies typeof Message.Type)
    },
    reportLoss() {
      channel.postMessage({ kind: "lost" } satisfies typeof Message.Type)
    },
    leave() {
      stream.close()
      channel.close()
      request.abort()
    },
  }
}
