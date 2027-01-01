import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { BunHttpServer } from "@effect/platform-bun"
import { fixtureLogs, storageLayer } from "../settings.ts"
import { Layer } from "effect"
import type { SqlClient } from "effect/sql"
import { Arrival } from "@easter-review-desk/event-delivery/arrival"
import { LiveEvents } from "@easter-review-desk/event-delivery/live"
import type { StoreMigrator } from "@easter-review-desk/storage/storage"

export const services = <E, R>(folder: string, store: Layer.Layer<SqlClient.SqlClient | StoreMigrator, E, R>) => Layer.mergeAll(
  store,
  Layer.succeed(IntakeFolder, folder),
  fixtureLogs,
  LiveEvents.layer,
  Arrival.layer,
).pipe(Layer.provideMerge(storageLayer), Layer.provideMerge(BunHttpServer.layerHttpServices))
