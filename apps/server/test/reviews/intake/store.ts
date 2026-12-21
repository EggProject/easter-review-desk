import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../../src/media/images/service.ts"
import { intakeMigration } from "../../../src/reviews/intake/migrations/intake.ts"
import { IntakeFolder } from "../../../src/reviews/intake/save.ts"
import { lifecycleMigration } from "../../../src/reviews/lifecycle/migrations/lifecycle.ts"
import { checkedPublication } from "../../storage/publication.ts"
import { reviewMigration } from "../../../src/storage/migrations/review.ts"
import { migrate } from "../../../src/storage/migrator.ts"
import { transientTestStore } from "../../storage/test-store.ts"

const prepare = migrate([
  { id: 1, name: "review", run: reviewMigration },
  { id: 2, name: "lifecycle", run: lifecycleMigration },
  { id: 3, name: "intake", run: intakeMigration },
])

export const inIntakeStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const services = Layer.mergeAll(
      transientTestStore(folder),
      checkedPublication,
      ImageService.layer,
      Layer.succeed(IntakeFolder, folder),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))
    return yield* prepare.pipe(Effect.andThen(use(folder)), Effect.provide(services))
  }))
