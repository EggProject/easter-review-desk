import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { config } from "@easter-review-desk/browser-harness/config"

const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: staticRoutes("batch-marking"),
  fetch: () => new Response(null, { status: 404 }),
})
console.log(JSON.stringify({ url: server.url.origin }))
