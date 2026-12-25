import { Schema } from "effect"
import type { Delivery, deskStream } from "./desk-stream"

// The path of the built module carries its checksum, so tabs of two builds never exchange messages.
const sharedName = import.meta.url

const Message = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("join"), join: Schema.String }),
  Schema.Struct({
    kind: Schema.Literal("snapshot"), stream: Schema.String, data: Schema.Unknown,
    joins: Schema.Array(Schema.String), lost: Schema.Boolean,
  }),
  Schema.Struct({ kind: Schema.Literal("event"), stream: Schema.String, data: Schema.Unknown }),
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
  // Listening starts before the request, so no event after the answering snapshot is missed.
  stream.join(tab)
  channel.postMessage({ kind: "join", join: tab } satisfies typeof Message.Type)
  navigator.locks.request(sharedName, { signal: request.signal }, () => {
    if (request.signal.aborted) return
    leading = true
    stream.lead()
    return held
  }).catch((error: unknown) => {
    if (!request.signal.aborted) console.error("Could not read the Review Desk event stream", error)
  })

  return {
    publish(delivery: Delivery) {
      const message = { stream: `${tab} ${String(delivery.stream)}`, data: delivery.data }
      channel.postMessage((delivery.kind === "snapshot"
        ? { ...message, kind: "snapshot", joins: delivery.joins, lost: delivery.lost }
        : { ...message, kind: "event" }) satisfies typeof Message.Type)
    },
    leave() {
      stream.close()
      channel.close()
      request.abort()
    },
  }
}
