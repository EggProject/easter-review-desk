import { Schema } from "effect"
import { TextContent } from "./tool-result.ts"

export const ToolError = Schema.Struct({
  content: Schema.NonEmptyArray(TextContent),
  isError: Schema.Literal(true),
})
export type ToolError = typeof ToolError.Type

export const jsonRpc = { jsonrpc: Schema.Literal("2.0"), id: Schema.Union([Schema.String, Schema.Finite]) }

export const ProtocolError = Schema.Struct({
  ...jsonRpc,
  id: Schema.NullOr(jsonRpc.id),
  error: Schema.Struct({
    code: Schema.Int,
    message: Schema.String,
    data: Schema.optionalKey(Schema.Json),
  }),
})
export type ProtocolError = typeof ProtocolError.Type
