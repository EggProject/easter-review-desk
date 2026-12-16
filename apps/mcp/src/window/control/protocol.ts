import { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { Schema } from "effect"

export const WindowOptions = Schema.Struct({
  address: Schema.String,
  profile: Schema.String,
  extensionPath: Schema.String,
  executable: Schema.optionalKey(Schema.String),
  chromeArguments: Schema.optionalKey(Schema.Array(Schema.String)),
})
export type WindowOptions = typeof WindowOptions.Type

export const WindowReply = Schema.Union([
  Schema.Literals(["opened", "focused", "busy", "closed"]),
  ToolError,
])

export function windowError(text: string): typeof ToolError.Type {
  return { isError: true, content: [{ type: "text", text }] }
}
