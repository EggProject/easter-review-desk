import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { config } from "@easter-review-desk/browser-harness/config"


const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: {
    ...staticRoutes("review-frame"),
    "/api/events": {
      GET: () =>
        new Response(event, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
