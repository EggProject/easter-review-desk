import { bundleExternals } from "../../runtime/bundle-assets.ts"
import { config } from "../../../src/settings.ts"
import { fileURLToPath } from "node:url"
import { paneFixture } from "./settings.ts"

async function build(name: string, settings = { minify: config.tests.minifyMcp }, plugins: Bun.BunPlugin[] = []) {
  const outdir = fileURLToPath(new URL(`../../../dist/integration/${name}/`, import.meta.url))
  const server = fileURLToPath(new URL("../../runtime/clock-entry.ts", import.meta.url))
  const observer = fileURLToPath(new URL("./observed-clock.ts", import.meta.url))
  await Bun.build({
    entrypoints: [server],
    outdir,
    target: "bun",
    minify: settings.minify,
    naming: "[name].[ext]",
    external: bundleExternals,
    plugins: [...plugins, {
      name: "observe-test-clock",
      setup(build) {
        build.onResolve({ filter: /^effect\/testing$/ }, ({ importer }) =>
          importer === server ? { path: observer } : undefined)
      },
    }],
  })
}

await Promise.all([
  build("default"),
  ...[1, 2].map(count => {
    const { settings, plugins } = paneFixture(count)
    return build(String(count), settings, plugins)
  }),
])

await Bun.build({
  entrypoints: [fileURLToPath(new URL("../tools/follow/server-entry.ts", import.meta.url))],
  outdir: fileURLToPath(new URL("../../../dist/integration/worker/", import.meta.url)),
  target: "bun",
  external: [...bundleExternals, "@electric-sql/pglite", "@electric-sql/pglite-prepopulatedfs"],
})
