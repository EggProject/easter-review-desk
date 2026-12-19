import { config } from "../config.ts"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { deserializeMessage, isJSONRPCResponse, serializeMessage } from "@modelcontextprotocol/client"
import type { JSONRPCRequest, JSONRPCResponse } from "@modelcontextprotocol/client"

interface Launch {
  readonly command: string
  readonly args: readonly string[]
  readonly cwd: string
  readonly env: NodeJS.ProcessEnv
}

type Request = (method: string, params: JSONRPCRequest["params"]) => Promise<JSONRPCResponse>

export async function runWireProcess({ command, args, cwd, env }: Launch, test: (request: Request) => Promise<void>) {
  const child = spawn(command, args, { cwd, env, stdio: "pipe", timeout: config.stdio.childTimeoutMs, killSignal: config.stdio.killSignal })
  let stdout = ""
  let stderr = ""
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk })
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk })
  const closed = once(child, "close")
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let id = 0
  try {
    await once(child, "spawn")
    await test(async (method, params) => {
      child.stdin.write(serializeMessage({ jsonrpc: "2.0", id: ++id, method, params }))
      const line = await lines.next()
      if (line.done) throw new Error(`Child exited before answering ${method}\n${stderr}`)
      const response = deserializeMessage(line.value)
      if (!isJSONRPCResponse(response) || response.id !== id) {
        throw new Error(`Unexpected response to ${method}: ${line.value}`)
      }
      return response
    })
  } finally {
    child.stdin.end()
    await closed
    if (child.exitCode !== 0) throw new Error(`Child failed: ${stderr}`)
  }
  if (!stdout.endsWith("\n")) throw new Error("Expected newline-terminated stdout")
  const frames = stdout.slice(0, -1).split("\n").map(deserializeMessage)
  if (frames.length !== id) throw new Error(`Expected ${String(id)} frames, got ${String(frames.length)}`)
  return { stderr }
}
