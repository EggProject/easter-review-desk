import { handler } from "../handler.ts"
import { registerDecisionsSearch } from "@easter-review-desk/hyper-transport/mcp/tools/decisions-search/register"
import { config } from "../../../../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect } from "effect"
import { openQueryHttp, type QueryRequest } from "../../../queries/http.ts"
import { inBatchStore } from "../../../reviews/batch/store.ts"
import { projectAddress } from "../project.ts"

const meta = { [PROTOCOL_VERSION_META_KEY]: config.mcp.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }

export const withQueryServer = <A, E, R>(use: (request: QueryRequest, address: string) => Effect.Effect<A, E, R>) =>
  inBatchStore(() => Effect.gen(function* () {
    const web = yield* openQueryHttp
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({
        hostname: kit.fixtures.host,
        port: kit.fixtures.port,
        fetch: (request) => {
          expect(request.headers.get("x-test-project-address")).toBe(projectAddress)
          return web.handler(request)
        },
      })),
      (running) => Effect.promise(() => running.stop(true)),
    )
    return yield* use(web.request, server.url.origin)
  }))

type Search = (args: Record<string, unknown>) => Promise<unknown>

export async function withHttp(address: string, use: (search: Search) => Promise<void>) {
  const request = handler(address, (server, request) => {
    registerDecisionsSearch(server, request)
  }, projectAddress)
  const listing = await request("tools/list", { _meta: meta })
  expect(listing).toMatchObject({ result: { tools: [{
    name: "decisions_search",
    inputSchema: { properties: {
      text: { type: "string" },
      issue: { type: "string" },
      outcome: { enum: ["accepted", "accepted-with-changes", "rejected"] },
      period: { properties: { from: { type: "string" }, to: { type: "string" } } },
    } },
    outputSchema: { properties: { decisions: { type: "array" } } },
  }] } })
  await use(async (args) => {
    const response = await request("tools/call", { _meta: meta, name: "decisions_search", arguments: args })
    if (!("result" in response)) throw new Error(JSON.stringify(response))
    const { _meta, resultType, ...payload } = response.result
    expect(_meta).toBeDefined()
    expect(resultType).toBe("complete")
    return payload
  })
}
