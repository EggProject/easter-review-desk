import { staticResponse, staticRoutes } from "../../../../scripts/browser/assets.ts"
import { config } from "@easter-review-desk/browser-harness/config"
import { fixturePreferences } from "../browser/fixture-preferences.ts"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { readdir } from "node:fs/promises"

const dist = new URL("../../../../dist/browser/prototype/", import.meta.url)
if (!(await Bun.file(new URL("index.html", dist)).exists())) throw new Error("Missing prototype web build")
const snapshot = await Bun.file(new URL("../../../test-kit/fixtures/prototype/snapshot.json", import.meta.url)).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

async function fileRoutes(folder: URL, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files.filter((entry) => entry.isFile()).map(({ name }) => {
      const path = encodeURIComponent(name)
      const file = Bun.file(new URL(path, folder))
      return [`${prefix}/${path}`, { GET: () => new Response(file) }]
    })
  )
}

const icons = ["/favicon.ico", "/icon.svg", "/apple-touch-icon.png"]
const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: {
    ...staticRoutes("prototype"),
    ...Object.fromEntries(icons.map(path => [path, { GET: () => staticResponse("prototype", path) }])),
    [preferencesPath]: fixturePreferences(),
    "/api/events": {
      GET: () => new Response(event, {
        headers: { "content-type": "text/event-stream" },
      }),
    },
    ...await fileRoutes(new URL("../../../test-kit/fixtures/prototype/media/", import.meta.url), "/api/media"),
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
