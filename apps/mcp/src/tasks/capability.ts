import { CLIENT_CAPABILITIES_META_KEY } from "@modelcontextprotocol/server"
import type { ServerContext } from "@modelcontextprotocol/server"
import { Schema } from "effect"

const extension = "io.modelcontextprotocol/tasks"
export const taskCapabilities = { extensions: { [extension]: {} } }
const hasTasks = Schema.is(Schema.Struct({
  [CLIENT_CAPABILITIES_META_KEY]: Schema.Struct({ extensions: Schema.Struct({ [extension]: Schema.Struct({}) }) }),
}))

export function acceptsTasks({ mcpReq }: ServerContext) {
  return hasTasks(mcpReq.envelope)
}
