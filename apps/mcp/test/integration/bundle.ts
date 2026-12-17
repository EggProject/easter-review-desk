import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { Effect } from "effect"

export const bundleEntries = (outdir: string) => Effect.promise(async () => {
  await Bun.build({
    entrypoints: [
      fileURLToPath(new URL("../../src/main.ts", import.meta.url)),
      fileURLToPath(new URL("../../../server/test/runtime/clock-entry.ts", import.meta.url)),
    ],
    outdir,
    target: "bun",
    minify: true,
    naming: "[name].[ext]",
    plugins: [{
      name: "source-relative-assets",
      setup(build) {
        build.onLoad({ filter: /\/apps\/(mcp|server)\/src\/.*\.ts$/ }, async ({ path }) => {
          const source = await Bun.file(path).text()
          if (!source.includes("import.meta.url")) return { loader: "ts", contents: source }
          const transpiler = new Bun.Transpiler({
            loader: "ts",
            target: "bun",
            define: { "import.meta.url": JSON.stringify(pathToFileURL(path).href) },
          })
          return { loader: "js", contents: transpiler.transformSync(source) }
        })
      },
    }],
  })
  return { mcp: join(outdir, "main.js"), server: pathToFileURL(join(outdir, "clock-entry.js")) }
}).pipe(Effect.uninterruptible)
