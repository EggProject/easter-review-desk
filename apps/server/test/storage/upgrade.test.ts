import { assertGoldenJson } from "@easter-review-desk/browser-harness/effect/golden-json"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { BunFileSystem } from "@effect/platform-bun"
import { expect, it } from "@effect/vitest"
import { Effect, Layer } from "effect"
import { ImageService } from "../../src/media/images/service.ts"
import { IntakeFolder } from "../../src/reviews/intake/save.ts"
import { migrations } from "../../src/runtime/migrations.ts"
import { MediaFinalizer } from "../../src/storage/media.ts"
import { migrate } from "../../src/storage/migrator.ts"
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
