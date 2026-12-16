import type { LiveEvent, RedirectRequest } from "@easter-review-desk-mcp/contract/http/events/events"
import { Context, Effect, Layer, PubSub, Semaphore, Stream } from "effect"
import type { SqlClient } from "effect/sql"
import { readDeskSnapshot } from "../queries/desk-snapshot.ts"

type Event = typeof LiveEvent.Type
export type CommittedEvent = Exclude<Event, { kind: "snapshot" | "redirect" }>

export class LiveEvents extends Context.Service<LiveEvents, {
  readonly stream: Stream.Stream<Event, never, SqlClient.SqlClient>
  readonly redirect: (request: typeof RedirectRequest.Type) => Effect.Effect<void>
  readonly commit: <A, E, R, R2>(
    write: Effect.Effect<A, E, R>,
    event: (saved: A) => Effect.Effect<CommittedEvent, never, R2>,
  ) => Effect.Effect<A, E, R | R2>
}>()("server/events/LiveEvents") {
  static readonly layer = Layer.effect(LiveEvents, Effect.gen(function* () {
    const bus = yield* PubSub.unbounded<Exclude<Event, { kind: "snapshot" }>>()
    yield* Effect.addFinalizer(() => PubSub.shutdown(bus))
    const order = yield* Semaphore.make(1)

    return LiveEvents.of({
      stream: Stream.unwrap(order.withPermit(Effect.gen(function* () {
        // The snapshot and subscription must share a boundary with every publishing write.
        const state = yield* readDeskSnapshot.pipe(Effect.orDie)
        const subscription = yield* PubSub.subscribe(bus)
        return Stream.succeed<Event>({ kind: "snapshot", state }).pipe(
          Stream.concat(Stream.fromSubscription(subscription)),
        )
      }))),
      redirect: (request) => order.withPermit(PubSub.publish(bus, request)).pipe(Effect.asVoid),
      commit: (write, event) => order.withPermit(Effect.uninterruptible(
        write.pipe(Effect.tap((saved) => event(saved).pipe(
          Effect.flatMap((change) => PubSub.publish(bus, change)),
        ))),
      )),
    })
  }))
}
