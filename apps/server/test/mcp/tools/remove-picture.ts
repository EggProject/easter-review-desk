import { readdir, unlink } from "node:fs/promises"
import { join } from "node:path"

// Select the unique stored key inside the isolated fixture, independent of the server's storage layout.
export async function removePicture(folder: string, key: string) {
  const files = await readdir(folder, { recursive: true, withFileTypes: true })
  const matches = files.filter((file) => file.isFile()).map((file) => join(file.parentPath, file.name))
    .filter((path) => path.endsWith(`/${key}`))
  const [path] = matches
  if (path === undefined || matches.length !== 1) throw new Error(`Expected one stored picture for ${key}`)
  await unlink(path)
}
