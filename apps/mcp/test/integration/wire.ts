import { config } from "../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir } from "node:fs/promises"
import { basename, join } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { CLIENT_CAPABILITIES_META_KEY, CLIENT_INFO_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Predicate } from "effect"

const main = fileURLToPath(new URL("../../dist/integration/default/main.js", import.meta.url))
export const extensions = { "io.modelcontextprotocol/tasks": {} }

export async function withMcp(
  address: string, folder: string, session: string,
  run: (rpc: Rpc) => Promise<void>, entry = main,
) {
  const home = join(folder, "home")
  await mkdir(home, { recursive: true })
  const runner = basename(process.execPath) === kit.stdio.runner ? process.execPath : kit.stdio.runner
  const child = spawn(runner, [entry, "--server", address], {
    env: { ...process.env, HOME: home, TMPDIR: folder, CLAUDE_CODE_SESSION_ID: session },
    stdio: ["pipe", "pipe", "inherit"],
  })
  const closed = once(child, "close")
  const reader = createInterface({ input: child.stdout })
  const lines = reader[Symbol.asyncIterator]()
  let id = 0
  try {
    await once(child, "spawn")
    await run(async (method, params = {}, capable = true) => {
      const requestId = ++id
      child.stdin.write(JSON.stringify({
        jsonrpc: "2.0", id: requestId, method,
        params: {
          ...params,
          _meta: {
            [PROTOCOL_VERSION_META_KEY]: config.protocolVersion,
            [CLIENT_CAPABILITIES_META_KEY]: capable ? { extensions } : {},
            [CLIENT_INFO_META_KEY]: { name: session, version: "1.0.0" },
          },
        },
      }) + "\n")
      const line = await lines.next()
      if (line.done) throw new Error(`Product stdio exited before answering ${method}`)
      const raw: unknown = JSON.parse(line.value)
      if (!Predicate.hasProperty(raw, "id") || raw.id !== requestId) throw new Error(line.value)
      return { raw, id: requestId }
    })
  } finally {
    child.stdin.end()
    await closed
    reader.close()
    if (child.exitCode !== 0) throw new Error(`Product stdio exited with ${String(child.exitCode)}`)
  }
}

export type Rpc = (method: string, params?: object, capable?: boolean) => Promise<{ raw: unknown; id: number }>
export type Frame = Awaited<ReturnType<Rpc>>

export function body({ raw }: Frame) {
  if (!Predicate.hasProperty(raw, "result")) throw new Error(JSON.stringify(raw))
  return raw.result
}
