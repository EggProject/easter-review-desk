import { withFreshFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { testStore, transientTestStore } from "../../storage/test-store.ts"

const markStore = (store: typeof testStore) => <A, E, R>(folder: string, use: Effect.Effect<A, E, R>, list = migrations) =>
  migrate(list).pipe(Effect.andThen(use), Effect.provide(Layer.mergeAll(
    store(folder), MediaFinalizer.layer, ImageService.layer,
    Layer.succeed(IntakeFolder, folder),
  ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)

export const openMarkStore = markStore(testStore)
const freshStore = markStore(transientTestStore)

export const inMarkStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  withFreshFolder((folder) => freshStore(folder, use(folder)))
