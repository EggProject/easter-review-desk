import { mkdir, symlink } from "node:fs/promises"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { bundle, document } from "../../src/runtime/settings.ts"

// Reproduce the server entry's relative layout without copying the web
// build or loading a second, unbundled instance of Effect in every child.
export async function bundleDirectory(folder: string) {
  const root = fileURLToPath(new URL("../../../../", import.meta.url))
  const outdir = join(folder, relative(root, fileURLToPath(new URL("../../src/runtime/", import.meta.url))))
  await mkdir(outdir, { recursive: true })
  // The frame bootstrap is embedded. The native dependency and static files stay external.
  for (const asset of [bundle, document, new URL("../../node_modules", import.meta.url)]) {
    const source = fileURLToPath(asset)
    const destination = join(folder, relative(root, source))
    await mkdir(dirname(destination), { recursive: true })
    await symlink(source, destination)
  }
  return outdir
}

// Sharp resolves its native binding from its own place, so a bundle leaves it to Bun at run time.
// No bundle may name a path of its checkout, because another machine takes it from the remote cache.
export const bundleExternals = ["sharp"]
