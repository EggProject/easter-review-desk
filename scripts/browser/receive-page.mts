import { mkdir, readdir, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { staticResponse } from "./assets.ts"

// Some existing desk servers accept a directory and own the API origin.
export async function receivePage(name: string, folder: string, dist = join(folder, "dist")) {
  const source = resolve(import.meta.dirname, "../../dist/browser", name)
  const entries = await readdir(source, { withFileTypes: true })
  const files = entries.filter(entry => entry.isFile()).map(entry => entry.name)
  const assets = await readdir(join(source, "assets"))
  await mkdir(join(dist, "assets"), { recursive: true })
  await Promise.all([...files, ...assets.map((file) => "assets/" + file)].map(async (path) => {
    const response = await staticResponse(name, path)
    if (!response.ok) throw new Error(`Missing ${name}/${path}: ${String(response.status)}`)
    await writeFile(join(dist, path), new Uint8Array(await response.arrayBuffer()))
  }))
  return dist
}
