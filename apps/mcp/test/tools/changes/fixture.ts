import { config } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk/test-kit/config"
import { fileURLToPath } from "node:url"
import { ToolError } from "@easter-review-desk/contract/mcp/errors"
import { mcpParseOptions } from "@easter-review-desk/contract/mcp/wire-values"
import { runWireProcess } from "@easter-review-desk/test-kit/stdio/wire-process"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Schema } from "effect"
import { inBatchStore } from "../../../../server/test/reviews/batch/store.ts"
import { openChangesHttp, type QueryRequest } from "./http.ts"
import { stdioProjectAddress } from "../../stdio/project-address.ts"

const entry = fileURLToPath(new URL("../../../dist/integration/worker/packages/test-kit/src/stdio/feature-entry.js", import.meta.url))
const feature = new URL("../../../dist/integration/worker/apps/mcp/test/tools/changes/feature.js", import.meta.url).href
const cwd = fileURLToPath(new URL(".", import.meta.url))
const meta = { [PROTOCOL_VERSION_META_KEY]: config.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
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
        expect(request.headers.get("x-stdio-project-address")).toBe(stdioProjectAddress)
        const before = intercept?.(request)
        return before === undefined ? web.handler(request) : Effect.runPromise(before).then(() => web.handler(request))
      },
    })),
    (running) => Effect.promise(() => running.stop(true)),
  )
  return yield* use({ request: web.request, address: server.url.origin, folder })
}))

export type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>

export async function withStdio(address: string, use: (call: Call) => Promise<void>) {
  const { stderr } = await runWireProcess({
    command: kit.stdio.runner,
    args: [entry, "--server", stdioProjectAddress],
    cwd,
    env: {
      PATH: process.env.PATH,
      CLAUDE_CODE_SESSION_ID: "session-changes",
      STDIO_FEATURE_MODULE: feature,
      STDIO_PROJECT_ADDRESS: stdioProjectAddress,
      STDIO_FIXTURE_ADDRESS: address,
    },
  }, async (request) => {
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
  })
  expect(stderr).toBe("")
}

export function toolError(body: unknown) {
  return decodeError(body)
}
