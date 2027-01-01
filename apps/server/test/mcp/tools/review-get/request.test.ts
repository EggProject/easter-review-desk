import { config as transportSettings } from "../../../../src/settings.ts"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { randomUUID } from "node:crypto"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { readServer } from "@easter-review-desk/hyper-transport/mcp/tools/review-get/server"

it.live("resolves the route and forwards the method, headers and body over HTTP", () =>
  Effect.promise(async () => {
    const server = Bun.serve({
      hostname: kit.fixtures.host,
      port: kit.fixtures.port,
      async fetch(request) {
        const { pathname, search } = new URL(request.url)
        return Response.json({
          path: pathname + search,
          method: request.method,
          type: request.headers.get("content-type"),
          body: await request.text(),
        })
      },
    })
    try {
      const body = '{"screen":"inbox"}'
      const request = Object.assign((init: RequestInit, path: string) => fetch(new URL(path, server.url), init), {
        files: transfers(transportSettings.mcp, server.url.origin, randomUUID(), Date.now),
      })
      const response = await readServer(reviewsRoutes.withdraw.replace(":reviewId", "r1") + "?source=desk", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }, request)
      if (!(response instanceof Response)) throw new Error(response.content[0].text)
      expect(await response.json()).toStrictEqual({
        path: "/api/reviews/r1/withdrawal?source=desk",
        method: "POST",
        type: "application/json",
        body,
      })
    } finally {
      await server.stop(true)
    }
  }))
