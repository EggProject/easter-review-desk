import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { config } from "@easter-review-desk/browser-harness/config"
import { snapshot } from "./snapshot.ts"

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    process.exit(0)
  })
}

const payload = JSON.stringify({ kind: "snapshot", state: snapshot })
const event = `event: message\ndata: ${payload}\n\n`
// The decision log reads its rows from the server and narrows them to the four fields itself.
const decisionRows = snapshot.decisions.map(({ id, outcome, optionLabel, note, reviewTitle, at }) => ({
  id, outcome, optionLabel, note, reviewTitle, at,
}))

const server = Bun.serve({
  hostname: config.fixtures.host,
  port: config.fixtures.port,
  routes: {
    ...staticRoutes("command-palette"),
    [eventsRoutes.stream]: {
      GET: () => new Response(event, { headers: { "content-type": "text/event-stream" } }),
    },
    [queriesRoutes.searchDecisions]: { GET: () => Response.json({ decisions: decisionRows }) },
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
