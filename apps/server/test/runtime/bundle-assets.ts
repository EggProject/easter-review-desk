import { mkdir, symlink } from "node:fs/promises"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { bundle, document } from "../../src/runtime/static.ts"

// Reproduce the server entry's relative layout without copying the web
// build or loading a second, unbundled instance of Effect in every child.
export async function bundleDirectory(folder: string) {
  const root = fileURLToPath(new URL("../../../../", import.meta.url))
  const outdir = join(folder, relative(root, fileURLToPath(new URL("../../src/runtime/", import.meta.url))))
  await mkdir(outdir, { recursive: true })
  // A copied server resolves its native dependency and frame bootstrap from this layout.
  for (const asset of [bundle, document, new URL("../../node_modules", import.meta.url), new URL("../../dist/html", import.meta.url)]) {
    const source = fileURLToPath(asset)
    const destination = join(folder, relative(root, source))
    await mkdir(dirname(destination), { recursive: true })
    await symlink(source, destination)
  }
  return outdir
}

// These modules resolve native bindings and product assets relative to
// their own location. Leave resolution to Bun without transforming source.
export const bundleAssets: Bun.BunPlugin = {
  name: "source-relative-assets",
  setup(build) {
    build.onResolve({ filter: /^(sharp|.*\/html\/frame-document\.ts)$/ }, ({ path, importer }) => ({
      path: Bun.resolveSync(path, dirname(importer)), external: true,
    }))
  },
}
