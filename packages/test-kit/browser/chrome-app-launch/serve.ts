import { readdir } from "node:fs/promises"

const dist = new URL("../../../../apps/web/dist/", import.meta.url)
const dataset = new URL("../../fixtures/prototype/", import.meta.url)
const snapshot = await Bun.file(new URL("snapshot.json", dataset)).text()
const event = `event: message\ndata: {"kind":"snapshot","state":${snapshot.trim().replaceAll("\n", "\ndata: ")}}\n\n`

async function fileRoutes(folder: URL, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(files.filter((file) => file.isFile()).map(({ name }) => {
    const path = encodeURIComponent(name)
    return [`${prefix}/${path}`, { GET: () => new Response(Bun.file(new URL(path, folder))) }]
  }))
}

function fixture(name: string) {
  return new Response(Bun.file(new URL(name, import.meta.url)))
}

const app = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(Bun.file(new URL("index.html", dist))) },
    "/measure": { GET: () => fixture("measure.html") },
    "/api/events": { GET: () => new Response(event, { headers: { "content-type": "text/event-stream" } }) },
    ...await fileRoutes(new URL("assets/", dist), "/assets"),
    ...await fileRoutes(new URL("media/", dataset), "/api/media"),
  },
  fetch: () => new Response(null, { status: 404 }),
})
const content = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => fixture("content.html") })
const unrelated = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => fixture("unrelated.html") })
console.log(JSON.stringify({ app: app.url.origin, content: content.url.origin, unrelated: unrelated.url.origin }))
