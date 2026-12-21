import { BunHttpServer } from "@effect/platform-bun"
import { Layer } from "effect"
import type { SqlClient } from "effect/sql"
import { Arrival } from "../events/arrival.ts"
import { LiveEvents } from "../events/live.ts"
import { ImageService } from "../media/images/service.ts"
import { IntakeFolder } from "../reviews/intake/save.ts"
import { MediaFinalizer } from "../storage/media.ts"
import type { StoreMigrator } from "../storage/migrator.ts"

export const services = <E, R>(folder: string, store: Layer.Layer<SqlClient.SqlClient | StoreMigrator, E, R>) => Layer.mergeAll(
  store,
  Layer.succeed(IntakeFolder, folder),
  ImageService.layer,
  MediaFinalizer.layer,
  LiveEvents.layer,
  Arrival.layer,
).pipe(Layer.provideMerge(BunHttpServer.layerHttpServices))
