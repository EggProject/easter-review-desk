import { Effect } from "effect"
import { type CommittedEvent, LiveEvents } from "../../events/live.ts"

export const publishAfterCommit = <A, E, R, R2>(
  write: Effect.Effect<A, E, R>,
  event: (saved: A) => Effect.Effect<CommittedEvent, never, R2>,
) => Effect.flatMap(LiveEvents, ({ commit }) => commit(write, event))
