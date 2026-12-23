import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { migrations } from "../../../src/runtime/migrations.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { migrate } from "../../../src/storage/migrator.ts"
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
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => batchStore(transientTestStore, list)(folder, use(folder))))

export const inBatchStore = freshStore(migrations)
export const inHistoricalBatchStore = freshStore(historical)
