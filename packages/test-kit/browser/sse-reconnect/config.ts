import { Schema } from "effect"
import settings from "../../config/sse-reconnect.json" with { type: "json" }

const screenshot = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+[\w-]+\.png$/))
const schema = Schema.Struct({
  screenshot: screenshot,
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeConfig(settings))
