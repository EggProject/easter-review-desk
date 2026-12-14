import { startOrigin } from "./origin-server.ts"
import type { Role } from "./origin-server.ts"
import type { Report } from "./report.ts"

function reported(role: Role, report: Report) {
  console.log(JSON.stringify({ role, report }))
}

const app = startOrigin("app", reported)
const content = startOrigin("content", reported)
const unrelated = startOrigin("unrelated", reported)

// The first line tells the caller where the three origins listen; every later line is one report.
console.log(JSON.stringify({ origins: { app: app.url.origin, content: content.url.origin, unrelated: unrelated.url.origin } }))
