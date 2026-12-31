import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { Effect, Layer } from "effect"
import { ImageService } from "../../src/media/images/service.ts"
import { checkedPublication } from "../storage/publication.ts"
import { migrations } from "../../src/runtime/migrations.ts"
import { migrate } from "../../src/storage/migrator.ts"
import { testStore } from "../storage/test-store.ts"

export const openSubmissionStore = <A, E, R>(folder: string, use: Effect.Effect<A, E, R>, list = migrations) =>
  migrate(list).pipe(Effect.andThen(use), Effect.provide(Layer.mergeAll(
    testStore(folder), checkedPublication, ImageService.layer,
  ).pipe(Layer.provideMerge(BunFileSystem.layer))), Effect.scoped)

export const inSubmissionStore = <A, E, R>(use: (folder: string) => Effect.Effect<A, E, R>, list = migrations) =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => openSubmissionStore(folder, use(folder), list)))
