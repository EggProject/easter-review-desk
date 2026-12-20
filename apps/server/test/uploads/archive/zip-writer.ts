import { Effect } from "effect"

export interface ZipMember {
  readonly name: string | Buffer
  readonly size: number
  readonly packedSize: number
  readonly checksum: number
  readonly method: 0 | 8
  readonly mode: number
  readonly packed: Iterable<Uint8Array>
}

export function* zipChunks(members: readonly ZipMember[]) {
  const directory: Buffer[] = []
  let offset = 0
  for (const member of members) {
    const name = typeof member.name === "string" ? Buffer.from(member.name) : member.name
    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x800, 6)
    local.writeUInt16LE(member.method, 8)
    local.writeUInt16LE(33, 12)
    local.writeUInt32LE(member.checksum, 14)
    local.writeUInt32LE(member.packedSize, 18)
    local.writeUInt32LE(member.size, 22)
    local.writeUInt16LE(name.length, 26)
    name.copy(local, 30)

    const central = Buffer.alloc(46 + name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4)
    local.copy(central, 6, 4, 30)
    central.writeUInt32LE((member.mode << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    name.copy(central, 46)
    directory.push(central)

    yield local
    yield* member.packed
    offset += local.length + member.packedSize
  }

  yield* directory
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(directory.length, 8)
  end.writeUInt16LE(directory.length, 10)
  end.writeUInt32LE(directory.reduce((total, record) => total + record.length, 0), 12)
  end.writeUInt32LE(offset, 16)
  yield end
}

export const writeChunks = (path: string, chunks: Iterable<Uint8Array>) => Effect.promise(async () => {
  const sink = Bun.file(path).writer()
  try {
    for (const chunk of chunks) await sink.write(chunk)
  } finally {
    await sink.end()
  }
}).pipe(Effect.uninterruptible)

export const writeZip = (path: string, members: readonly ZipMember[]) => writeChunks(path, zipChunks(members))
