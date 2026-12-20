import { Schema } from "effect"
import settings from "../../config/extension-capture.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^(\.\.\/){4}docs\/evidence\/issue-[1-9]\d*\/$/))
const schema = Schema.Struct({
  evidenceDirectory: directory,
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const config = Object.freeze(decodeConfig(settings))
