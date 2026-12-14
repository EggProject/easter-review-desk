import { readdir } from "node:fs/promises"

const dist = new URL("../../../../apps/web/dist/", import.meta.url)
const media = new URL("../../fixtures/prototype/media/", import.meta.url)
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

const index = Bun.file(new URL("index.html", dist))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(index) },
    "/api/events": {
      GET: (request) =>
        new Response(isEmptyStore(request) ? emptyEvent : fullEvent, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    ...(await fileRoutes(new URL("assets/", dist), "/assets")),
    ...(await fileRoutes(media, "/api/media")),
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
