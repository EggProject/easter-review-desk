import { tempFolder } from "@easter-review-desk-mcp/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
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
])

export const inMarkStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const services = Layer.mergeAll(
      storeLayer(folder), MediaFinalizer.layer, ImageService.layer,
      Layer.succeed(IntakeFolder, folder),
      Layer.succeed(IntakeDelivery, { deliver: () => Effect.succeed("window") }),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))
    return yield* prepare.pipe(Effect.andThen(use(folder)), Effect.provide(services))
  }))
