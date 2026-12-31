import { login } from "../../../../scripts/browser/accounts.mts"
import { config } from "@easter-review-desk/browser-harness/config"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { Schema } from "effect"

const decodeReady = Schema.decodeUnknownSync(Schema.Struct({ url: Schema.URLFromString }))

async function launch(folder: string, port: string) {
  const service = await startService("apps/server/test/runtime/test-entry.ts", [
    "apps/server/dist/runtime/main.js", folder, "--host", config.fixtures.host, "--port", port,
  ])
  try {
    const { url } = decodeReady(service.line)
    if (url.protocol !== `${config.fixtures.scheme}:` || url.hostname !== config.fixtures.host || Number(url.port) <= 0 || url.href !== url.origin + "/") {
      throw new Error(`Invalid server readiness address: ${url.href}`)
    }
    return { url, stop: () => service.stop() }
  } catch (error) {
    await service.stop()
    throw error
  }
}

export async function withServer(run: (origin: string, restart: () => Promise<void>, folder: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), "server-restart-"))
  try {
    let running = await launch(folder, String(config.fixtures.port))
    const { origin, port } = running.url
    let release
    try {
      release = await login(folder, origin)
      await run(origin, async () => {
        await running.stop()
        running = await launch(folder, port)
        if (running.url.origin !== origin) throw new Error(`Restart bound to ${running.url.origin}, expected ${origin}`)
      }, folder)
    } finally {
      release?.()
      await running.stop()
    }
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}
