import { open, type FileHandle } from "node:fs/promises"
import { Effect, Schema } from "effect"

// Reads a docker save archive (a tar file): its manifest and the platform of each image config.
const block = 512
const decoder = new TextDecoder()

interface Entry {
  readonly offset: number
  readonly size: number
}

const text = (bytes: Uint8Array, start: number, length: number) =>
  decoder.decode(bytes.subarray(start, start + length)).replace(/\0.*$/s, "")

const paxPath = (record: string) => /(?:^|\n)\d+ path=([^\n]*)\n/.exec(record)?.[1]

async function readAt(handle: FileHandle, offset: number, size: number) {
  const bytes = new Uint8Array(size)
  const { bytesRead } = await handle.read(bytes, 0, size, offset)
  return bytes.subarray(0, bytesRead)
}

async function listEntries(handle: FileHandle): Promise<ReadonlyMap<string, Entry>> {
  const entries = new Map<string, Entry>()
  let offset = 0
  let longName: string | undefined
  for (;;) {
    const header = await readAt(handle, offset, block)
    if (header.length < block || header.every((byte) => byte === 0)) return entries
    const size = Number.parseInt(text(header, 124, 12).trim() || "0", 8)
    const type = text(header, 156, 1)
    const prefix = text(header, 345, 155)
    const name = longName ?? (prefix === "" ? text(header, 0, 100) : `${prefix}/${text(header, 0, 100)}`)
    const data = offset + block
    longName = undefined
    if (type === "x" || type === "L") {
      const record = decoder.decode(await readAt(handle, data, size))
      longName = type === "L" ? record.replace(/\0.*$/s, "") : paxPath(record)
    } else if (type === "0" || type === "") {
      entries.set(name.replace(/^\.\//, ""), { offset: data, size })
    }
    offset = data + Math.ceil(size / block) * block
  }
}

const manifestSchema = Schema.Array(Schema.Struct({ Config: Schema.String, RepoTags: Schema.Array(Schema.String) }))
const imageConfig = Schema.Struct({ architecture: Schema.String, os: Schema.String })

export interface ArchiveImage {
  readonly tags: readonly string[]
  readonly platform: string
}

export class ArchiveInvalid extends Schema.TaggedError<ArchiveInvalid>()("ArchiveInvalid", {
  path: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `az image-csomag nem olvasható: ${this.path}`
  }
}

async function readImages(path: string): Promise<readonly ArchiveImage[]> {
  const handle = await open(path, "r")
  try {
    const entries = await listEntries(handle)
    const json = async (name: string): Promise<unknown> => {
      const entry = entries.get(name)
      if (entry === undefined) throw new Error(`missing ${name}`)
      return JSON.parse(decoder.decode(await readAt(handle, entry.offset, entry.size)))
    }
    const manifest = Schema.decodeUnknownSync(manifestSchema)(await json("manifest.json"))
    return await Promise.all(manifest.map(async ({ Config, RepoTags }) => {
      const { architecture, os } = Schema.decodeUnknownSync(imageConfig)(await json(Config))
      return { tags: RepoTags, platform: `${os}/${architecture}` }
    }))
  } finally {
    await handle.close()
  }
}

export const readArchive = (path: string) => Effect.tryPromise({
  try: () => readImages(path),
  catch: (cause) => new ArchiveInvalid({ path, cause }),
})
