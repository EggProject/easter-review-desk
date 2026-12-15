import { createHash } from "node:crypto"
import type { DeskSnapshot } from "@easter-review-desk-mcp/contract/http/events/events"
import { openEvents } from "./event-log.ts"

export interface ServiceInventory {
  readonly ids: readonly string[]
  readonly mediaHashes: readonly string[]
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

export async function readServiceInventory(serviceUrl: string): Promise<ServiceInventory> {
  const snapshot = await readServiceSnapshot(serviceUrl)
  const hashes = await Promise.all(snapshot.submissions.flatMap((submission) =>
    submission.marks.map(async ({ picture }) => {
      const response = await fetch(`${serviceUrl}${picture.src}`)
      if (!response.ok) throw new Error(`Could not read stored media ${picture.src}: HTTP ${String(response.status)}`)
      return createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex")
    })))
  return {
    ids: snapshot.submissions.map(({ id }) => id).sort(),
    mediaHashes: hashes.sort(),
  }
}
