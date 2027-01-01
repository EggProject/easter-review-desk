import type { LiveEvent } from "@easter-review-desk/http-contract/events/events"
import { Context, Effect, Layer, PubSub, Semaphore, Stream } from "effect"
import type { SqlClient } from "effect/sql"
import { readDeskSnapshot } from "@easter-review-desk/review-operations/queries"

type Event = typeof LiveEvent.Type
export type CommittedEvent = Exclude<Event, { kind: "snapshot" }>

export class LiveEvents extends Context.Service<LiveEvents, {
  readonly stream: Stream.Stream<Event, never, SqlClient.SqlClient>
  readonly commit: <A, E, R, R2>(
    write: Effect.Effect<A, E, R>,
    event: (saved: A) => Effect.Effect<CommittedEvent | null, never, R2>,
  ) => Effect.Effect<A, E, R | R2>
}>()("server/events/LiveEvents") {
  static readonly layer = Layer.effect(LiveEvents, Effect.gen(function* () {
    const bus = yield* PubSub.unbounded<Exclude<Event, { kind: "snapshot" }>>()
    yield* Effect.addFinalizer(() => PubSub.shutdown(bus))
    const order = yield* Semaphore.make(1)

    return LiveEvents.of({
      stream: Stream.unwrap(order.withPermit(Effect.gen(function* () {
        // The snapshot and subscription share one boundary with every publishing write.
        const state = yield* readDeskSnapshot.pipe(Effect.orDie)
        const subscription = yield* PubSub.subscribe(bus)
        return Stream.succeed<Event>({ kind: "snapshot", state }).pipe(
          Stream.concat(Stream.fromSubscription(subscription)),
        )
      }))),
      commit: (write, event) => order.withPermit(Effect.uninterruptible(
        write.pipe(Effect.tap((saved) => event(saved).pipe(
          Effect.flatMap((change) => change === null ? Effect.void : PubSub.publish(bus, change)),
        ))),
      )),
    })
  }))
}
