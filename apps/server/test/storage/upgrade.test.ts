import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { ImageService } from "@easter-review-desk/review-operations/images"
import { IntakeFolder } from "@easter-review-desk/review-operations/review-operations"
import { migrations } from "../../src/runtime/store.ts"
import { MediaFinalizer } from "@easter-review-desk/storage/media"
import { migrate } from "@easter-review-desk/storage/storage"
import { releaseRecords } from "./release-records.ts"
import { testStore } from "./test-store.ts"
import { restoreRelease, verifyRelease } from "./upgrade-fixture.ts"

it.live("keeps the v0.61.0 records, permissions and media after reopening and hides the retired theme in responses", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    const store = () => Layer.mergeAll(
      testStore(folder), MediaFinalizer.layer, ImageService.layer, Layer.succeed(IntakeFolder, folder),
    ).pipe(Layer.provideMerge(BunFileSystem.layer))
    const records = yield* restoreRelease(folder).pipe(Effect.provide(store()))
    yield* migrate(migrations).pipe(Effect.provide(store()))
    yield* Effect.gen(function* () {
      expect(yield* migrate(migrations)).toEqual([])
      const { rows } = yield* releaseRecords
      assertGoldenJson(JSON.parse(JSON.stringify(rows)), records.rows)
      yield* verifyRelease(folder)
    }).pipe(Effect.provide(store()), Effect.scoped)
  }))
