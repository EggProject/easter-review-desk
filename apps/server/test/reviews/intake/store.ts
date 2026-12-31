import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { checkedPublication } from "../../storage/publication.ts"
import { migrations } from "../../../src/runtime/store.ts"
import { migrate } from "@easter-review-desk/storage/storage"
import { transientTestStore } from "../../storage/test-store.ts"

export const inIntakeStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>, list = migrations) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const services = Layer.mergeAll(
      transientTestStore(folder),
      checkedPublication,
      ImageService.layer,
      Layer.succeed(IntakeFolder, folder),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))
    return yield* migrate(list).pipe(Effect.andThen(use(folder)), Effect.provide(services))
  }))
