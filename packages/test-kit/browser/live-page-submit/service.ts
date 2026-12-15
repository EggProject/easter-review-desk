import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Schema } from "effect"
import { startService, type StartedService } from "../../src/browser/service.ts"

const decodeLine = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.String }))

export interface DeskService {
  readonly url: string
  readonly store: string
  stop(): Promise<void>
}

export async function startDeskService(): Promise<DeskService> {
  const parent = await mkdtemp(join(tmpdir(), "live-submit-store-"))
  let service: StartedService | undefined
  const stop = async () => {
    try {
      await service?.stop()
    } finally {
      await rm(parent, { recursive: true, force: true })
    }
  }
  try {
    const previous = process.env.TMPDIR
    process.env.TMPDIR = parent
    let starting: Promise<StartedService>
    try {
      starting = startService("apps/server/test/submissions/serve.ts")
    } finally {
      if (previous === undefined) delete process.env.TMPDIR
      else process.env.TMPDIR = previous
    }
    service = await starting
    const { url } = decodeLine(service.line)
    const stores = await readdir(parent, { withFileTypes: true })
    const [store] = stores.filter((entry) => entry.isDirectory() && entry.name.startsWith("review-desk-"))
    if (store === undefined) throw new Error("Missing isolated submission store")
    return { url, store: join(parent, store.name), stop }
  } catch (error) {
    await stop()
    throw error
  }
}
