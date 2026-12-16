import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { requestServer } from "../../../src/tools/review-get/server.ts"

it.live("resolves the route and forwards the method, headers and body over HTTP", () =>
  Effect.promise(async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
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
      const response = await requestServer("/api/events/redirect?source=desk", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }, ["--server", new URL("/base", server.url).href])
      if (!(response instanceof Response)) throw new Error(response.content[0].text)
      expect(await response.json()).toStrictEqual({
        path: "/api/events/redirect?source=desk",
        method: "POST",
        type: "application/json",
        body,
      })
    } finally {
      await server.stop(true)
    }
  }))
