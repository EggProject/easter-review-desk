import { mkdir, readdir, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { staticResponse } from "./assets.ts"

// Some existing desk servers accept a directory and own the API origin.
export async function receivePage(name: string, folder: string, dist = join(folder, "dist")) {
  const source = "../../dist/browser/" + name
  const assets = await readdir(resolve(import.meta.dirname, source, "assets"))
  await mkdir(join(dist, "assets"), { recursive: true })
  await Promise.all(["index.html", ...assets.map((file) => "assets/" + file)].map(async (path) => {
    const response = await staticResponse(name, path)
    if (!response.ok) throw new Error(`Missing ${name}/${path}: ${String(response.status)}`)
    await writeFile(join(dist, path), new Uint8Array(await response.arrayBuffer()))
  }))
  return dist
}
