import { bundleDirectory } from "../../runtime/bundle-assets.ts"
import { copyFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { Effect } from "effect"

export const bundleEntries = (folder: string, name = "default") => Effect.promise(async () => {
  const outdir = await bundleDirectory(folder)
  const file = "clock-entry.js"
  await copyFile(new URL(`../../../../dist/integration/${name}/${file}`, import.meta.url), join(outdir, file))
  return { server: pathToFileURL(join(outdir, file)) }
}).pipe(Effect.uninterruptible)
