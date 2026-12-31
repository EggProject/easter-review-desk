import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { Schema } from "effect"
import { staticRoutes } from "../../../../scripts/browser/assets.ts"
import { startService } from "@easter-review-desk/browser-harness/browser-harness"
import { config } from "@easter-review-desk/browser-harness/config"

interface DeskFixture {
  readonly events: (request: Request) => Promise<Response>
  readonly config: () => Response
  readonly log: (viewer: string) => Record<string, unknown>
}

export async function startFixture(name: string, prepare: (desk: string, html: string) => Promise<DeskFixture>) {
  const html = await startService("apps/server/test/html/browser.ts")
  let viewer: ReturnType<typeof Bun.serve> | undefined
  try {
    const { desk, entry } = Schema.decodeUnknownSync(Schema.Struct({ desk: Schema.String, entry: Schema.String }))(html.line)
    const fixture = await prepare(desk, new URL(entry).origin)
    viewer = Bun.serve({
      hostname: config.fixtures.host,
      port: config.fixtures.port,
      routes: {
        ...staticRoutes(name),
        [eventsRoutes.stream]: { GET: fixture.events },
        "/fixture/config": { GET: fixture.config },
        "/favicon.ico": { GET: () => new Response(null, { status: 204 }) },
      },
      fetch: () => new Response(null, { status: 404 }),
    })
    const stopped = Promise.withResolvers<undefined>()
    process.once("SIGTERM", () => { stopped.resolve(undefined) })
    process.once("SIGINT", () => { stopped.resolve(undefined) })
    console.log(JSON.stringify(fixture.log(viewer.url.origin)))
    await stopped.promise
  } finally {
    await Promise.all([viewer?.stop(true), html.stop()])
  }
}
