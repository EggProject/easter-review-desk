import { mediaPrefix } from "@easter-review-desk-mcp/contract/http/media/group"
import { config } from "../../config.ts"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Predicate } from "effect"

type DownloadPicture = (src: string) => Promise<{ path: string; bytes: Buffer }>

function failureDetail(cause: unknown) {
  if (Predicate.hasProperty(cause, "syscall") && Predicate.hasProperty(cause, "code") && typeof cause.code === "string") {
    return `Fájlrendszerhiba (${cause.code}).`
  }
  return cause instanceof Error ? cause.message : String(cause)
}

export async function withMarkPictures<A>(
  read: (path: string) => Promise<Response>,
  use: (download: DownloadPicture) => Promise<A>,
): Promise<A> {
  let folder: string | undefined
  const download: DownloadPicture = async (src) => {
    const key = src.startsWith(mediaPrefix)
      ? /^([A-Za-z0-9][A-Za-z0-9._-]*(?:%2F[1-9][0-9]*\.png)?)$/.exec(src.slice(mediaPrefix.length))?.[1]
      : undefined
    try {
      if (key === undefined) throw new Error("Érvénytelen médiaútvonal.")
      folder ??= await mkdtemp(join(tmpdir(), config.picturePrefix))
      const path = join(folder, key.replace(/\.png$/, "") + config.pictureExtension)
      const response = await read(src)
      if (!response.ok) throw new Error(`HTTP ${String(response.status)}.`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.byteLength === 0) throw new Error("A kép üres.")
      await writeFile(path, bytes, { mode: Number.parseInt(config.pictureMode, 8) })
      return { path, bytes }
    } catch (cause) {
      throw new Error(`${src}: a kivágott kép nem olvasható. ${failureDetail(cause)}`, { cause })
    }
  }
  try {
    return await use(download)
  } catch (cause) {
    if (folder !== undefined) await rm(folder, { recursive: true, force: true })
    throw cause
  }
}
