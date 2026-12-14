import { LiveEvent } from "@easter-review-desk-mcp/contract/http/events/events"
import { Effect, Stream } from "effect"
import { Sse } from "effect/encoding"
import type { openEventHttp } from "./http.ts"

export const openFrames = Effect.fnUntraced(function* (request: Effect.Success<typeof openEventHttp>["request"]) {
  const response = yield* request("/api/events")
  const body = response.body
  if (response.status !== 200 || !response.headers.get("content-type")?.includes("text/event-stream") || body === null) {
    return yield* Effect.die(new Error(
      `GET /api/events: ${String(response.status)} ${response.headers.get("content-type") ?? "no content type"}`,
    ))
  }
  const pull = yield* Stream.fromReadableStream({ evaluate: () => body, onError: (error) => error }).pipe(
    Stream.decodeText(),
    Stream.pipeThroughChannel(Sse.decodeDataSchema(LiveEvent)),
    Stream.rechunk(1),
    Stream.toPull,
  )
  return pull.pipe(Effect.map(([frame]) => frame.data))
})
