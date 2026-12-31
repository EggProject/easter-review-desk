import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { migrations } from "../../../src/runtime/migrations.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { testStore, transientTestStore } from "../../storage/test-store.ts"

const markStore = (store: typeof testStore) => <A, E, R>(folder: string, use: Effect.Effect<A, E, R>, list = migrations) =>
  migrate(list).pipe(Effect.andThen(use), Effect.provide(Layer.mergeAll(
    store(folder), MediaFinalizer.layer, ImageService.layer,
    Layer.succeed(IntakeFolder, folder),
  ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)

export const openMarkStore = markStore(testStore)
const freshStore = markStore(transientTestStore)

export const inMarkStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => freshStore(folder, use(folder))))
