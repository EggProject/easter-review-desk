import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { beforeAll } from "@effect/vitest"
import { Effect } from "effect"
import { copyFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { bundleDirectory } from "./bundle-assets.ts"

export let entry: URL
beforeAll(() => Effect.gen(function* () {
  const folder = yield* tempFolder
  const outdir = yield* Effect.promise(() => bundleDirectory(folder))
  entry = pathToFileURL(join(outdir, "main.js"))
  yield* Effect.promise(() => copyFile(new URL("../../dist/runtime/main.js", import.meta.url), entry))
}))
