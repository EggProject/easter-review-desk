import { decodeReport } from "./report.ts"
import type { Report } from "./report.ts"

export type Role = "app" | "content" | "unrelated"

const titles = {
  app: "Review Desk app fixture",
  content: "Isolated HTML content",
  unrelated: "Unrelated page",
} as const satisfies Record<Role, string>

const page = Bun.file(new URL("probe.html", import.meta.url))
const script = Bun.file(new URL("probe.js", import.meta.url))

export function startOrigin(role: Role, onReport: (role: Role, report: Report) => void) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    routes: {
      "/": {
        GET: async () =>
          new Response((await page.text()).replaceAll("{{title}}", titles[role]), {
            headers: { "content-type": "text/html; charset=utf-8" },
          }),
      },
      "/probe.js": { GET: () => new Response(script) },
      "/report": {
        POST: async (request) => {
          try {
            onReport(role, decodeReport(await request.text()))
          } catch {
            return new Response(null, { status: 400 })
          }
          return new Response(null, { status: 204 })
        },
      },
    },
    fetch: () => new Response(null, { status: 404 }),
  })
}
