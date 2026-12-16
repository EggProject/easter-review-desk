import { BunHttpServer } from "@effect/platform-bun"
import { Layer } from "effect"
import { Arrival } from "../events/arrival.ts"
import { LiveEvents } from "../events/live.ts"
import { ImageService } from "../media/images/service.ts"
import { IntakeFolder } from "../reviews/intake/save.ts"
import { MediaFinalizer } from "../storage/media.ts"
import { storeLayer } from "../storage/store.ts"

export const services = (folder: string) => Layer.mergeAll(
  storeLayer(folder),
  Layer.succeed(IntakeFolder, folder),
  ImageService.layer,
  MediaFinalizer.layer,
  LiveEvents.layer,
  Arrival.layer,
).pipe(Layer.provideMerge(BunHttpServer.layerHttpServices))
