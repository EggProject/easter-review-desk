import { join, relative, sep } from "node:path"
import { fileURLToPath } from "node:url"
import { readdir } from "node:fs/promises"
import { Effect } from "effect"

const bundle = new URL("../../../web/dist/", import.meta.url)
const document = new URL("../../../../packages/contract/openapi.json", import.meta.url)

export const loadStatic = Effect.tryPromise({
  try: async () => {
    const index = Bun.file(new URL("index.html", bundle))
    const openapi = Bun.file(document)
    if (!await index.exists() || !await openapi.exists()) {
      throw new Error("The web build and generated OpenAPI document are required")
    }
    const directory = fileURLToPath(bundle)
    const assets = await readdir(directory, { recursive: true, withFileTypes: true })
    const files = new Map([
      ["/", index], ["/index.html", index], ["/openapi.json", openapi],
    ])
    for (const asset of assets) {
      if (!asset.isFile()) continue
      const location = join(asset.parentPath, asset.name)
      const path = `/${relative(directory, location).split(sep).map(encodeURIComponent).join("/")}`
      if (!files.has(path)) files.set(path, Bun.file(location))
    }
    return (method: string, path: string) => {
      const file = files.get(path)
      return method === "GET" && file !== undefined ? new Response(file) : new Response(null, { status: 404 })
    }
  },
  catch: (cause) => new Error("Cannot load server artifacts", { cause }),
})
