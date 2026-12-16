import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { Effect } from "effect"
import { fileURLToPath } from "node:url"
import { openQueryHttp, type QueryRequest } from "../../../../server/test/queries/http.ts"
import { inBatchStore } from "../../../../server/test/reviews/batch/store.ts"
import { stdioProjectAddress } from "../../stdio/project-address.ts"

const entry = fileURLToPath(new URL("../../../../../packages/test-kit/src/stdio/feature-entry.ts", import.meta.url))
const feature = new URL("./feature.ts", import.meta.url).href
const cwd = fileURLToPath(new URL(".", import.meta.url))
const meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }

export const withQueryServer = <A, E, R>(use: (request: QueryRequest, address: string) => Effect.Effect<A, E, R>) =>
  inBatchStore(() => Effect.gen(function* () {
    const web = yield* openQueryHttp
    const server = yield* Effect.acquireRelease(
      Effect.sync(() => Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch: (request) => {
          expect(request.headers.get("x-stdio-project-address")).toBe(stdioProjectAddress)
          return web.handler(request)
        },
      })),
      (running) => Effect.promise(() => running.stop(true)),
    )
    return yield* use(web.request, server.url.origin)
  }))

type Search = (args: Record<string, unknown>) => Promise<unknown>

export async function withStdio(address: string, use: (search: Search) => Promise<void>) {
  const { stderr } = await runWireProcess({
    command: "bun",
    args: [entry, "--server", stdioProjectAddress],
    cwd,
    env: {
      PATH: process.env.PATH,
      CLAUDE_CODE_SESSION_ID: "session-one",
      STDIO_FEATURE_MODULE: feature,
      STDIO_PROJECT_ADDRESS: stdioProjectAddress,
      STDIO_FIXTURE_ADDRESS: address,
    },
  }, async (request) => {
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
  })
  expect(stderr).toBe("")
}
