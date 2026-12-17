import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startService } from "@easter-review-desk-mcp/test-kit/browser/service"
import { Schema } from "effect"

const decodeReady = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.URLFromString }))

async function launch(folder: string, port: string) {
  const service = await startService("apps/server/src/main.ts", ["--host", "127.0.0.1", "--port", port, "--data-dir", folder])
  try {
    const { url } = decodeReady(service.line)
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || Number(url.port) <= 0 || url.href !== url.origin + "/") {
      throw new Error(`Invalid server readiness address: ${url.href}`)
    }
    return { url, stop: () => service.stop() }
  } catch (error) {
    await service.stop()
    throw error
  }
}

export async function withServer(run: (origin: string, restart: () => Promise<void>) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "server-restart-"))
  try {
    let running = await launch(folder, "0")
    const { origin, port } = running.url
    try {
      await run(origin, async () => {
        await running.stop()
        running = await launch(folder, port)
        if (running.url.origin !== origin) throw new Error(`Restart bound to ${running.url.origin}, expected ${origin}`)
      })
    } finally {
      await running.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}
