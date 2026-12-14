import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { batchMigration } from "../../../src/reviews/batch/migrations/batch.ts"
import { IntakeDelivery } from "../../../src/reviews/intake/delivery.ts"
import { intakeMigration } from "../../../src/reviews/intake/migrations/intake.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { lifecycleMigration } from "../../../src/reviews/lifecycle/migrations/lifecycle.ts"
import { marksMigration } from "../../../src/reviews/marks/migrations/marks.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { reviewMigration } from "../../../src/storage/migrations/review.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { storeLayer } from "../../../src/storage/store.ts"

const prepare = migrate([
  { id: 1, name: "review", run: reviewMigration },
  { id: 2, name: "lifecycle", run: lifecycleMigration },
  { id: 3, name: "intake", run: intakeMigration },
  { id: 4, name: "marks", run: marksMigration },
  { id: 5, name: "batch", run: batchMigration },
])

export const openBatchStore = <A, E, R>(folder: string, use: Effect.Effect<A, E, R>) =>
  prepare.pipe(Effect.andThen(use), Effect.provide(Layer.mergeAll(
    storeLayer(folder), MediaFinalizer.layer, ImageService.layer,
    Layer.succeed(IntakeFolder, folder),
    Layer.succeed(IntakeDelivery, { deliver: () => Effect.succeed("window") }),
  ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)

export const inBatchStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => openBatchStore(folder, use(folder))))
