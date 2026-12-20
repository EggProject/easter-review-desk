import { Schema } from "effect"
import settings from "../../config/assembled-mcp.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+$/))
const schema = Schema.Struct({
  evidenceDirectory: directory,
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeConfig(settings))
