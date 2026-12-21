import { handler, type Wire } from "../handler.ts"
import { createServer } from "node:http"
import { once } from "node:events"
import { randomUUID } from "node:crypto"
import { transfers } from "../../../../src/mcp/media/transfers.ts"
import { registerSubmissionAssign } from "../../../../src/mcp/tools/submission-assign/register.ts"
import { registerSubmissionsList } from "../../../../src/mcp/tools/submissions-list/register.ts"
import { config } from "../../../../src/config.ts"
import { config as kit } from "@easter-review-desk/test-kit/config"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { projectAddress } from "../project.ts"

const _meta = { [PROTOCOL_VERSION_META_KEY]: config.mcp.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} }
type Tool = "submission_assign" | "submissions_list"
type Request = Wire
type Call = (name: Tool, args: Record<string, unknown>) => Promise<Awaited<ReturnType<Request>>>

export async function withWire(address: string, _folder: string, use: (call: Call, listTools: () => ReturnType<Request>) => Promise<void>) {
  const listener = createServer()
  listener.listen(kit.fixtures.port, kit.fixtures.host)
  await once(listener, "listening")
  try {
    const bound = listener.address()
    if (!bound || typeof bound === "string") throw new Error("Missing HTTP address")
    const origin = "http://" + kit.fixtures.host + ":" + String(bound.port)
    const files = transfers(origin, randomUUID(), Date.now)
    listener.on("request", (req, res) => {
      const request = new Request(new URL(req.url ?? "/", origin).href)
      void files.handle(request, (source) => fetch(new URL(new URL(source.url).pathname, address)))
        .then(async (response) => {
          res.writeHead(response.status)
          res.end(Buffer.from(await response.arrayBuffer()))
        }).catch(() => { res.destroy() })
    })
    const request = handler(address, (server, request) => {
      registerSubmissionsList(server, request)
      registerSubmissionAssign(server, request)
    }, projectAddress, files)
    await use(
      (name, args) => request("tools/call", { _meta, name, arguments: args }),
      () => request("tools/list", { _meta }),
    )
  } finally {
    listener.close()
    await once(listener, "close")
  }
}

export async function toolBody(call: Call, name: Tool, args: Record<string, unknown>) {
  const response = await call(name, args)
  if (!("result" in response)) throw new Error(JSON.stringify(response))
  const { _meta: metadata, resultType, ...body } = response.result
  if (resultType !== "complete") throw new Error(JSON.stringify({ metadata, resultType, body }))
  return body
}
