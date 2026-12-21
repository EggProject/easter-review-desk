import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { intakeMigration } from "../../../src/reviews/intake/migrations/intake.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { lifecycleMigration } from "../../../src/reviews/lifecycle/migrations/lifecycle.ts"
import { marksMigration } from "../../../src/reviews/marks/migrations/marks.ts"
import { MediaFinalizer } from "../../../src/storage/media.ts"
import { reviewMigration } from "../../../src/storage/migrations/review.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { testStore, transientTestStore } from "../../storage/test-store.ts"

const prepare = migrate([
  { id: 1, name: "review", run: reviewMigration },
  { id: 2, name: "lifecycle", run: lifecycleMigration },
  { id: 3, name: "intake", run: intakeMigration },
  { id: 4, name: "marks", run: marksMigration },
])

const markStore = (store: typeof testStore) => <A, E, R>(folder: string, use: Effect.Effect<A, E, R>) =>
  prepare.pipe(Effect.andThen(use), Effect.provide(Layer.mergeAll(
    store(folder), MediaFinalizer.layer, ImageService.layer,
    Layer.succeed(IntakeFolder, folder),
  ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)

export const openMarkStore = markStore(testStore)
const freshStore = markStore(transientTestStore)

export const inMarkStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => freshStore(folder, use(folder))))
