import { isServeLine } from "@easter-review-desk/browser-harness/guards"
import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { config } from "@easter-review-desk/browser-harness/config"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"

const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

async function proxy(request: Request, marksUrl: string): Promise<Response> {
  const url = new URL(request.url)
  const target = new URL(url.pathname + url.search, marksUrl)
  const headers = new Headers(request.headers)
  headers.delete("host")
  const hasBody = request.method !== "GET" && request.method !== "HEAD"
  return fetch(target, {
    method: request.method,
    headers,
    ...(hasBody ? { body: await request.arrayBuffer() } : {}),
  })
}

const termination = Promise.withResolvers<undefined>()
function terminate() {
  termination.resolve(undefined)
}
process.on("SIGTERM", terminate)
process.on("SIGINT", terminate)

const marks = await startService("apps/server/test/reviews/marks/browser.ts")
try {
  if (!isServeLine(marks.line)) throw new Error("unexpected mark service line")
  const marksUrl = marks.line.url
  const server = Bun.serve({
    hostname: config.fixtures.host,
    port: config.fixtures.port,
    routes: {
      ...staticRoutes("text-diff"),
      [eventsRoutes.stream]: {
        GET: () =>
          new Response(event, {
            headers: { "content-type": "text/event-stream" },
          }),
      },
    },
    fetch: (request) => {
      const url = new URL(request.url)
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/fixture/")) {
        return proxy(request, marksUrl)
      }
      return new Response(null, { status: 404 })
    },
  })

  console.log(JSON.stringify({ url: server.url.origin }))
  await termination.promise
  await server.stop(true)
} finally {
  await marks.stop()
}
