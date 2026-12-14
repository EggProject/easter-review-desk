import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

export type DownloadPicture = (src: string) => Promise<string>

export async function withMarkPictures<A>(
  read: (path: string) => Promise<Response>,
  use: (download: DownloadPicture) => Promise<A>,
): Promise<A> {
  let folder: string | undefined
  const download: DownloadPicture = async (src) => {
    const key = /^\/api\/media\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(src)?.[1]
    let path = src
    try {
      if (key === undefined) throw new Error("Érvénytelen médiaútvonal.")
      folder ??= await mkdtemp(join(tmpdir(), "review-crops-"))
      path = join(folder, key.endsWith(".png") ? key : `${key}.png`)
      const response = await read(src)
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
      const bytes = await response.arrayBuffer()
      if (bytes.byteLength === 0) throw new Error("A kép üres.")
      await writeFile(path, new Uint8Array(bytes), { mode: 0o600 })
      return path
    } catch (cause) {
      throw new Error(`${path}: a kivágott kép nem olvasható.`, { cause })
    }
  }
  try {
    return await use(download)
  } catch (cause) {
    if (folder !== undefined) await rm(folder, { recursive: true, force: true })
    throw cause
  }
}
