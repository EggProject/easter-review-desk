import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

export const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))

export async function fileRoutes(folder: string, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(join(folder, name))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}
