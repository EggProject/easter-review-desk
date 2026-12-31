import { withFreshFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { migrations } from "../../../src/runtime/store.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrate } from "@easter-review-desk/storage/storage"
import { testStore, transientTestStore } from "../../storage/test-store.ts"

const historical = migrations.filter(({ id }) => id <= 5)

const batchStore = (store: typeof testStore, list = migrations) => <A, E, R>(folder: string, use: Effect.Effect<A, E, R>) =>
  migrate(list).pipe(Effect.andThen(use), Effect.provide(Layer.mergeAll(
    store(folder), MediaFinalizer.layer, ImageService.layer,
    Layer.succeed(IntakeFolder, folder),
  ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)

export const openBatchStore = batchStore(testStore)
export const openHistoricalBatchStore = batchStore(testStore, historical)

const freshStore = (list: typeof migrations) => <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  withFreshFolder((folder) => batchStore(transientTestStore, list)(folder, use(folder)))

export const inBatchStore = freshStore(migrations)
export const inPreIdentityStore = freshStore(migrations.slice(0, 12))
export const inHistoricalBatchStore = freshStore(historical)
