import { config } from "../../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { fileURLToPath } from "node:url"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { stdioProjectAddress } from "../../stdio/project-address.ts"

const entry = new URL("../../../dist/integration/worker/packages/test-kit/src/stdio/feature-entry.js", import.meta.url)
const _meta = { [PROTOCOL_VERSION_META_KEY]: config.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
type Tool = "submission_assign" | "submissions_list"
type Request = Parameters<Parameters<typeof runWireProcess>[1]>[0]
type Call = (name: Tool, args: Record<string, unknown>) => Promise<Awaited<ReturnType<Request>>>

export async function withWire(address: string, folder: string, use: (call: Call, listTools: () => ReturnType<Request>) => Promise<void>) {
  const { stderr } = await runWireProcess({
    command: kit.stdio.runner,
    args: ["run", fileURLToPath(entry), "--server", stdioProjectAddress],
    cwd: import.meta.dirname,
    env: {
      PATH: process.env.PATH,
      TMPDIR: folder,
      STDIO_FEATURE_MODULE: new URL("../../../dist/integration/worker/apps/mcp/test/tools/submissions/feature.js", import.meta.url).href,
      STDIO_PROJECT_ADDRESS: stdioProjectAddress,
      STDIO_FIXTURE_ADDRESS: address,
    },
  }, (request) => use(
    (name, args) => request("tools/call", { _meta, name, arguments: args }),
    () => request("tools/list", { _meta }),
  ))
  if (stderr !== "") throw new Error(stderr)
}

export async function toolBody(call: Call, name: Tool, args: Record<string, unknown>) {
  const response = await call(name, args)
  if (!("result" in response)) throw new Error(JSON.stringify(response))
  const { _meta: metadata, resultType, ...body } = response.result
  if (resultType !== "complete") throw new Error(JSON.stringify({ metadata, resultType, body }))
  return body
}
