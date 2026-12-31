import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

async function fileRoutes(folder: string, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(join(folder, name))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}

const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: {
    ...staticRoutes("batch-editor"),
    "/api/events": {
      GET: () =>
        new Response(event, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    ...(await fileRoutes(
      join(fileURLToPath(new URL("../../fixtures/prototype/media", import.meta.url))),
      "/api/media"
    )),
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
