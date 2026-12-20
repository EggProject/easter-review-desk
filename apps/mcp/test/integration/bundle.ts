import { bundleDirectory } from "../../../server/test/runtime/bundle-assets.ts"
import { copyFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { Effect } from "effect"

export const bundleEntries = (folder: string, name = "default") => Effect.promise(async () => {
  const outdir = await bundleDirectory(folder)
  for (const file of ["main.js", "main.js.jsc", "clock-entry.js"]) {
    await copyFile(new URL(`../../dist/integration/${name}/${file}`, import.meta.url), join(outdir, file))
  }
  return { mcp: join(outdir, "main.js"), server: pathToFileURL(join(outdir, "clock-entry.js")) }
}).pipe(Effect.uninterruptible)
