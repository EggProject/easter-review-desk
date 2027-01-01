import { decodeConfig } from "@easter-review-desk/hyper-transport/config"
import { serverData } from "../../../../scripts/browser/server-settings.mts"
import { createHash } from "node:crypto"
import { readFile, readdir } from "node:fs/promises"
import { join, relative } from "node:path"
import type { DeskSnapshot } from "@easter-review-desk/http-contract/events/events"
import { openEvents } from "./event-log.ts"
import type { DeskService } from "./service.ts"

const serverSettings = decodeConfig(serverData)

export interface ServiceInventory {
  readonly ids: readonly string[]
  readonly media: ReadonlyArray<{ readonly path: string; readonly hash: string }>
}

export async function readServiceSnapshot(serviceUrl: string): Promise<typeof DeskSnapshot.Type> {
  const log = await openEvents(serviceUrl)
  try {
    const snapshot = log.events.find((event) => event.kind === "snapshot")
    if (snapshot?.kind !== "snapshot") throw new Error("Missing service snapshot.")
    return snapshot.state
  } finally {
    await log.close()
  }
}

export async function readServiceInventory(service: DeskService): Promise<ServiceInventory> {
  const snapshot = await readServiceSnapshot(service.url)
  const files = await readdir(service.store, { recursive: true, withFileTypes: true })
  const media = await Promise.all(files.filter((file) => file.isFile()).map(async (file) => {
    const absolute = join(file.parentPath, file.name)
    const path = relative(service.store, absolute)
    if (path === serverSettings.auth.secretFile) return undefined
    if (path.startsWith(serverSettings.tests.pgliteDirectory + "/")) return undefined
    return { path, hash: createHash("sha256").update(await readFile(absolute)).digest("hex") }
  }))
  return {
    ids: snapshot.submissions.map(({ id }) => id).sort(),
    media: media.filter((file) => file !== undefined).sort((a, b) => a.path.localeCompare(b.path)),
  }
}
