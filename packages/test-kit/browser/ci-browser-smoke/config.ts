import { Schema } from "effect"
import settings from "../../config/ci-browser-smoke.json" with { type: "json" }

const schema = Schema.Struct({
  evidenceFile: Schema.String.check(Schema.isPattern(/^(\.\.\/){4}docs\/evidence\/issue-[1-9]\d*\/[\w-]+\.png$/)),
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const config = Object.freeze(decodeConfig(settings))
