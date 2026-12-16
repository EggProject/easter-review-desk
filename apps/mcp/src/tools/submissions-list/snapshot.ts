import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { EventsGroup } from "@easter-review-desk-mcp/contract/http/events/group"
import { Effect, Option, Stream } from "effect"
import { Sse } from "effect/encoding"
import type { ReadServer } from "../review-get/server.ts"

export async function readSubmissions(read: ReadServer) {
  const path = EventsGroup.endpoints.stream.path
  const response = await read(path)
  const body = response.body
  if (!response.ok || body === null) {
    await body?.cancel()
    throw new Error(`${path}: HTTP ${String(response.status)}.`)
  }
  const first = await Effect.runPromise(Stream.fromReadableStream({
    evaluate: () => body,
    onError: (cause) => cause,
  }).pipe(
    Stream.decodeText(),
    Stream.pipeThroughChannel(Sse.decodeDataSchema(LiveEvent)),
    Stream.runHead,
  ))
  if (Option.isNone(first) || first.value.data.kind !== "snapshot") {
    throw new Error(`${path}: Hiányzik az állapotkép.`)
  }
  return first.value.data.state.submissions
}
