import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "@effect/vitest"
import { Effect, Predicate } from "effect"
import { openProcess } from "../../../server/test/runtime/process.ts"
import { rows } from "../../../server/test/tasks/database.ts"
import { claimProfile } from "../../src/window/control/ownership.ts"
import { instant } from "../tools/follow/stimuli.ts"
import { withMcp, type Rpc } from "./wire.ts"

const clockEntry = new URL("../../../server/test/runtime/clock-entry.ts", import.meta.url)
export const start = Effect.fnUntraced(function* (folder: string, minute: number = 0, entry: URL = clockEntry) {
  let tick = Promise.withResolvers<unknown>()
  const { url, child } = yield* openProcess(folder, entry, [String(Date.parse(instant(minute)))], (message) => { tick.resolve(message) })
  return {
    address: url.origin,
    advance: async (to: number) => {
      tick = Promise.withResolvers<unknown>()
      const timestamp = Date.parse(instant(to))
      child.send(timestamp)
      expect(await tick.promise).toMatchObject({ timestamp })
    },
  }
})

export async function windowCall(address: string, folder: string, run: (rpc: Rpc) => Promise<void>, screen = false, mcp?: string) {
  const executable = join(folder, "chrome")
  const release = Promise.withResolvers<undefined>()
  const routes: string[] = []
  const lifetime = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(request) {
      if (request.method === "GET") {
        const [row] = rows(folder, "SELECT id FROM review_identity ORDER BY rowid DESC LIMIT 1")
        if (!Predicate.hasProperty(row, "id") || typeof row.id !== "string") throw new Error("Missing saved review")
        return new Response(address + "/?review=" + row.id)
      }
      routes.push(await request.text())
      await release.promise
      return new Response()
    },
  })
  const fake = fileURLToPath(new URL("../window/launch/fake-chrome.ts", import.meta.url))
  const bootstrap = new URL("../../src/window/launch/blank.html", import.meta.url).href
  const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3", import.meta.url))
  const target = screen ? JSON.stringify(address + "/?screen=decisions") : "(await (await fetch(" + JSON.stringify(lifetime.url.href) + ")).text())"
  try {
    await writeFile(executable, `#!${process.execPath}
import { writeFileSync } from "node:fs"
writeFileSync(${JSON.stringify(join(folder, "profile"))}, process.argv[2].split("=")[1])
process.argv = [process.execPath, ${JSON.stringify(fake)}, ${JSON.stringify(extension)}, ${target}, ${JSON.stringify(bootstrap)}, "owner", ${JSON.stringify(lifetime.url.href)}]
await import(${JSON.stringify(fake)})
`, { mode: 0o700 })
    await withMcp(address, folder, "worker-27", run, executable, mcp)
    await expect.poll(() => routes.length).toBe(1)
    if (screen) expect(routes).toEqual([address + "/?screen=decisions"])
  } finally {
    release.resolve(undefined)
    await lifetime.stop()
    const file = Bun.file(join(folder, "profile"))
    if (await file.exists()) {
      const profile = await file.text()
      await expect.poll(() => {
        const unlock = claimProfile(profile)
        unlock?.()
        return Boolean(unlock)
      }).toBe(true)
    }
  }
}
