import { bundleStdioFeature } from "@easter-review-desk-mcp/test-kit/stdio/bundle-feature"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Effect, Predicate } from "effect"
import tasks from "../../../../../packages/contract/test/mcp/tasks.json" with { type: "json" }
import { stdioProjectAddress } from "../../stdio/project-address.ts"

export const serverMeta = { "io.modelcontextprotocol/serverInfo": { name: "review-desk", version: "0.0.0" } }
export const extensions = { "io.modelcontextprotocol/tasks": {} }

type RequestWire = Parameters<Parameters<typeof runWireProcess>[1]>[0]
export type Response = Awaited<ReturnType<RequestWire>>
type Request = (method: string, params: { _meta: ReturnType<typeof meta>; [key: string]: unknown }) => Promise<Response>

export const bundledWire = Effect.map(bundleStdioFeature(new URL("./feature.ts", import.meta.url)),
  ({ entryPath, featurePath }) => async (address: string, folder: string, session: string, use: (rpc: Request) => Promise<void>) => {
    const { stderr } = await runWireProcess({
      command: "bun",
      args: ["run", entryPath, "--server", stdioProjectAddress],
      cwd: import.meta.dirname,
      env: {
        PATH: process.env.PATH,
        TMPDIR: folder,
        CLAUDE_CODE_SESSION_ID: session,
        STDIO_FEATURE_MODULE: featurePath,
        STDIO_PROJECT_ADDRESS: stdioProjectAddress,
        STDIO_FIXTURE_ADDRESS: address,
      },
    }, async (request) => {
      await use(async (method, { _meta, ...params }) =>
        request(method, { ...params, _meta: { ..._meta, [CLIENT_INFO_META_KEY]: { name: session, version: "1.0.0" } } }))
    })
    expect(stderr).toBe("")
  })

export function meta(capable = true) {
  return { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: capable ? { extensions } : {} }
}

export const call = (rpc: Request, name: string, reviewId: string, capable = true) =>
  rpc("tools/call", { name, arguments: { review_id: reviewId }, _meta: meta(capable) })

export const poll = (rpc: Request, taskId: string, capable = true) =>
  rpc("tasks/get", { taskId, _meta: meta(capable) })

export const cancel = (rpc: Request, taskId: string, capable = true) =>
  rpc("tasks/cancel", { taskId, _meta: meta(capable) })

export function result(response: Response) {
  if (!Predicate.hasProperty(response, "result")) throw new Error(JSON.stringify(response))
  return response.result
}

export function expectResult(response: Response, body: object) {
  expect(response).toStrictEqual({ jsonrpc: "2.0", id: response.id, result: { ...body, _meta: serverMeta } })
}

export function expectCancel(response: Response) {
  expect(response).toStrictEqual({ ...tasks.cancelAck, id: response.id })
}
