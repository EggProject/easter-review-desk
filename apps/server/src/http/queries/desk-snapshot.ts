import { EventsGroup } from "@easter-review-desk/http-contract/events/group"
import { Effect, Stream } from "effect"
import { HttpApi, HttpApiBuilder } from "effect/http-api"
import { readDeskSnapshot } from "@easter-review-desk/review-operations/queries"

const api = HttpApi.make("review-desk").add(EventsGroup)

export const deskSnapshotHandler = HttpApiBuilder.handler(api, "events", "stream", () =>
  readDeskSnapshot.pipe(Effect.orDie, Effect.map((state) => Stream.succeed({ kind: "snapshot" as const, state }))))
