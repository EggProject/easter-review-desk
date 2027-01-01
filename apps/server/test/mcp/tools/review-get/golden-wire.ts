import { config as transportSettings, config } from "../../../../src/settings.ts"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { expect } from "@effect/vitest"
import { CLIENT_INFO_META_KEY, createMcpHandler, isJSONRPCResponse, McpServer } from "@modelcontextprotocol/server"
import { Effect } from "effect"
import { transfers } from "@easter-review-desk/hyper-transport/mcp/media/transfers"
import { register } from "@easter-review-desk/hyper-transport/mcp/registration/register"
import { meta } from "../follow/wire.ts"

export const instant = Date.UTC(2026, 0, 3, 12)
const address = "https://desk.example.invalid"

export function goldenWire(dispatch: (request: Request) => Promise<Response>) {
  const request = (path: string, init?: RequestInit) => dispatch(new Request(new URL(path, address), init))
  const files = transfers(transportSettings.mcp, address, "decision-wire-test", () => instant)
  const send = Object.assign((init: RequestInit, path: string) => request(path, init), { files })
  const mcp = createMcpHandler(() => {
    const server = new McpServer({ name: "review-desk", version: contractConfig.taskVersion }, {
      supportedProtocolVersions: [config.mcp.protocolVersion],
    })
    register(server, send, address, config.mcp.skillUri)
    return server
  }, { legacy: "reject" })

  let sequence = 0
  const invoke = (method: string, key: string, input: object, tasks: boolean) => Effect.promise(async () => {
    const id = ++sequence
    const _meta = { ...meta(tasks), [CLIENT_INFO_META_KEY]: { name: "decision-wire", version: "1.0.0" } }
    const response = await mcp.fetch(new Request(new URL("/mcp", address), {
      method: "POST",
      headers: {
        accept: "application/json, text/event-stream", "content-type": "application/json",
        "mcp-method": method, "mcp-protocol-version": config.mcp.protocolVersion,
        ...(key ? { "mcp-name": key } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params: { ...input, _meta } }),
    }))
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(response.status, bytes.toString()).toBe(200)
    const frame: unknown = JSON.parse(bytes.toString())
    if (!isJSONRPCResponse(frame) || !("result" in frame)) throw new Error(bytes.toString())
    expect(frame.id).toBe(id)
    expect(frame.result, bytes.toString()).not.toHaveProperty("isError", true)
    return { bytes, result: frame.result }
  })

  return {
    request: (path: string, init?: RequestInit) => Effect.promise(() => request(path, init)),
    list: () => invoke("tools/list", "", {}, true),
    call: (name: string, args: object, tasks = true) => invoke("tools/call", name, { name, arguments: args }, tasks),
    completed: (taskId: string) => invoke("tasks/get", taskId, { taskId }, true),
  }
}

export type GoldenWire = ReturnType<typeof goldenWire>
