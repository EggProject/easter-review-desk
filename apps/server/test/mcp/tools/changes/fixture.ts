import { handler } from "../handler.ts"
import { registerReviewAnnotate } from "@easter-review-desk/hyper-transport/mcp/tools/review-annotate/register"
import { registerReviewWithdraw } from "@easter-review-desk/hyper-transport/mcp/tools/review-withdraw/register"
import { config } from "../../../../src/settings.ts"
import { config as kit } from "@easter-review-desk/browser-harness/config"
import { ToolError } from "@easter-review-desk/mcp-contract/errors"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/wire-values"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { inBatchStore } from "../../../reviews/batch/store.ts"
import { openChangesHttp, type QueryRequest } from "./http.ts"
import { projectAddress } from "../project.ts"

const meta = { [PROTOCOL_VERSION_META_KEY]: config.mcp.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
const decodeError = Schema.decodeUnknownSync(ToolError, mcpParseOptions)

export interface ChangesContext {
  readonly request: QueryRequest
  readonly address: string
  readonly folder: string
}

export const withChangesServer = <A, E, R>(
  use: (context: ChangesContext) => Effect.Effect<A, E, R>,
  intercept?: (request: Request) => Effect.Effect<void, unknown> | undefined,
) => inBatchStore((folder) => Effect.gen(function* () {
  const web = yield* openChangesHttp(folder)
  const server = yield* Effect.acquireRelease(
    Effect.sync(() => Bun.serve({
      hostname: kit.fixtures.host,
      port: kit.fixtures.port,
      fetch: (request) => {
        expect(request.headers.get("x-test-project-address")).toBe(projectAddress)
        const before = intercept?.(request)
        return before === undefined ? web.handler(request) : Effect.runPromise(before).then(() => web.handler(request))
      },
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  return yield* use({ request: web.request, address: server.url.origin, folder })
}))

export type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>

export async function withHttp(address: string, use: (call: Call) => Promise<void>) {
  const request = handler(address, (server, request) => {
    registerReviewAnnotate(server, request)
    registerReviewWithdraw(server, request)
  }, projectAddress)
  const listing = await request("tools/list", { _meta: meta })
  expect(listing).toMatchObject({ result: { tools: [
    { name: "review_annotate" },
    { name: "review_withdraw" },
  ] } })
  await use(async (name, args) => {
    const response = await request("tools/call", { _meta: meta, name, arguments: args })
    if (!("result" in response)) throw new Error(JSON.stringify(response))
    const { _meta: metadata, resultType, ...body } = response.result
    expect(resultType).toBe("complete")
    expect(metadata).toMatchObject({ "io.modelcontextprotocol/serverInfo": { name: "review-desk" } })
    return body
  })
}

export function toolError(body: unknown) {
  return decodeError(body)
}
