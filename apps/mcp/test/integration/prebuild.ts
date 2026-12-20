import { Effect } from "effect"
import { relative } from "node:path"
import { cp } from "node:fs/promises"
import { bundleStdioFeature, prebuildStdio } from "@easter-review-desk-mcp/test-kit/stdio/bundle-feature"
import { bundleAssets } from "../../../server/test/runtime/bundle-assets.ts"
import { config } from "../../src/config.ts"
import { fileURLToPath } from "node:url"
import { paneFixture } from "./settings.ts"

async function build(name: string, settings = config, plugins: Bun.BunPlugin[] = []) {
  const outdir = fileURLToPath(new URL(`../../dist/integration/${name}/`, import.meta.url))
  const server = fileURLToPath(new URL("../../../server/test/runtime/clock-entry.ts", import.meta.url))
  const observer = fileURLToPath(new URL("./observed-clock.ts", import.meta.url))
  await Bun.build({
    entrypoints: [server],
    outdir,
    target: "bun",
    minify: settings.minify,
    naming: "[name].[ext]",
    plugins: [...plugins, bundleAssets, {
      name: "observe-test-clock",
      setup(build) {
        build.onResolve({ filter: /^effect\/testing$/ }, ({ importer }) =>
          importer === server ? { path: observer } : undefined)
      },
    }],
  })
  // Bun loads the adjacent bytecode cache when each stdio session starts.
  await Bun.build({
    entrypoints: [fileURLToPath(new URL("../../src/main.ts", import.meta.url))],
    outdir,
    target: "bun",
    format: "cjs",
    bytecode: true,
    minify: settings.minify,
    naming: "[name].[ext]",
    plugins,
  })
}

await Promise.all([
  build("default"),
  ...[1, 2].map(count => {
    const { settings, plugins } = paneFixture(count)
    return build(String(count), settings, plugins)
  }),
])

await prebuildStdio(new URL("../../dist/integration/worker/", import.meta.url), [
  new URL("../../src/session/register.ts", import.meta.url),
  new URL("../../src/skill/register.ts", import.meta.url),
  new URL("../tools/follow/feature.ts", import.meta.url),
  new URL("../tools/changes/feature.ts", import.meta.url),
  new URL("../tools/decisions-search/feature.ts", import.meta.url),
  new URL("../tools/review-get/feature.ts", import.meta.url),
  new URL("../tools/submissions/feature.ts", import.meta.url),
  new URL("../tools/review-send/feature.ts", import.meta.url),
])
await Bun.build({
  entrypoints: [fileURLToPath(new URL("../tools/follow/server-entry.ts", import.meta.url))],
  outdir: fileURLToPath(new URL("../../dist/integration/worker/", import.meta.url)),
  target: "bun",
  plugins: [bundleAssets],
})

await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
  const feature = new URL("../../../../packages/test-kit/test/stdio/probe-feature.ts", import.meta.url)
  const { directory, entryPath, featurePath } = yield* bundleStdioFeature(feature)
  const output = new URL("../../dist/integration/probe/", import.meta.url)
  yield* Effect.promise(async () => {
    await cp(directory, output, { recursive: true })
    await Bun.write(new URL("entry.txt", output), relative(directory, entryPath))
    await Bun.write(new URL("feature.txt", output), relative(directory, featurePath))
  })
})))
