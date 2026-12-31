import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { config } from "@easter-review-desk/browser-harness/config"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const bundle = process.env.INBOX_BROWSER_BUNDLE
if (!bundle) throw new Error("INBOX_BROWSER_BUNDLE must point to the inbox suite bundle")
const dist = pathToFileURL(join(bundle, "index.html"))
const media = new URL("../../fixtures/prototype/media/", import.meta.url)
const checkoutSvg = await Bun.file(new URL("picture-13.svg", media)).text()
// The prototype supplies the artwork and simulates the mismatch in metadata.
const widthMismatchSvg = checkoutSvg.replace(/^(<svg [^>]*?\bwidth=")390"/, (_, prefix: string) =>
  `${prefix}400"`
)
const snapshot = await Bun.file(new URL("./fixtures/snapshot.json", import.meta.url)).text()
const emptySnapshot = await Bun.file(
  new URL("./fixtures/empty-snapshot.json", import.meta.url)
).text()

function snapshotEvent(state: string): string {
  const payload = `{"kind":"snapshot","state":${state.trim()}}`
  return `event: message\ndata: ${payload.replaceAll("\n", "\ndata: ")}\n\n`
}

const fullEvent = snapshotEvent(snapshot)
const emptyEvent = snapshotEvent(emptySnapshot)

function isEmptyStore(request: Request): boolean {
  const header = request.headers.get("cookie") ?? ""
  return header
    .split(";")
    .some((part) => part.trim() === "inbox-store=empty")
}

async function fileRoutes(folder: URL, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(new URL(path, folder))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}

const index = Bun.file(dist)
const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: {
    "/": { GET: () => new Response(index) },
    [eventsRoutes.stream]: {
      GET: (request) =>
        new Response(isEmptyStore(request) ? emptyEvent : fullEvent, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    ...(await fileRoutes(new URL("assets/", dist), "/assets")),
    ...(await fileRoutes(media, mediaPrefix.slice(0, -1))),
    [`${mediaPrefix}picture-13.svg`]: {
      GET: () => new Response(widthMismatchSvg, { headers: { "content-type": "image/svg+xml" } }),
    },
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
