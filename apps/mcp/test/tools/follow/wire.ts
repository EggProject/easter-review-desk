import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { expect } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Predicate, Schema } from "effect"

const entry = fileURLToPath(new URL("../../../../../packages/test-kit/src/stdio/feature-entry.ts", import.meta.url))
export const serverMeta = { "io.modelcontextprotocol/serverInfo": { name: "review-desk", version: "0.0.0" } }
export const extensions = { "io.modelcontextprotocol/tasks": {} }

const ResponseEnvelope = Schema.Struct({ jsonrpc: Schema.Literal("2.0"), id: Schema.Int })
const isResponse = Schema.is(ResponseEnvelope)
type Response = typeof ResponseEnvelope.Type
type Request = (method: string, params: { _meta: ReturnType<typeof meta>; [key: string]: unknown }) => Promise<Response>

export async function wire(address: string, folder: string, session: string, use: (rpc: Request) => Promise<void>) {
  const child = spawn("bun", ["run", entry, "--server", address], {
    cwd: import.meta.dirname,
    stdio: "pipe",
    timeout: 5000,
    killSignal: "SIGKILL",
    env: {
      PATH: process.env.PATH,
      TMPDIR: folder,
      CLAUDE_CODE_SESSION_ID: session,
      STDIO_FEATURE_MODULE: new URL("./feature.ts", import.meta.url).href,
      STDIO_PROJECT_ADDRESS: address,
      STDIO_FIXTURE_ADDRESS: address,
    },
  })
  const closed = once(child, "close")
  let stderr = ""
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let id = 0
  try {
    await once(child, "spawn")
    await use(async (method, { _meta, ...params }) => {
      child.stdin.write(JSON.stringify({
        jsonrpc: "2.0", id: ++id, method,
        params: { ...params, _meta: { ..._meta, [CLIENT_INFO_META_KEY]: { name: session, version: "1.0.0" } } },
      }) + "\n")
      const line = await lines.next()
      if (line.done) throw new Error(`No response to ${method}: ${stderr}`)
      const message: unknown = JSON.parse(line.value)
      if (!isResponse(message) || message.id !== id) throw new Error(`Unexpected response to ${method}: ${line.value}`)
      return message
    })
  } finally {
    child.stdin.end()
    await closed
  }
  expect(child.exitCode).toBe(0)
  expect((await lines.next()).done).toBe(true)
  expect(stderr).toBe("")
}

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
