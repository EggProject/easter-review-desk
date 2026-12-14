import { Schema } from "effect"

export const TextContent = Schema.Struct({ type: Schema.Literals(["text"]), text: Schema.String })
const ImageContent = Schema.Struct({ type: Schema.Literals(["image"]), data: Schema.String, mimeType: Schema.String })
const content = Schema.Array(Schema.Union([TextContent, ImageContent]))

export const Acknowledgment = Schema.Struct({ content })
export type Acknowledgment = typeof Acknowledgment.Type

export const callToolResult = <Payload extends Schema.Constraint>(structuredContent: Payload) =>
  Schema.Struct({ content, structuredContent })
