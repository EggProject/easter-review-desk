import { Schema } from "effect"
import settings from "../../config/live-state.json" with { type: "json" }

const positiveInt = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const directory = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+$/))
const schema = Schema.Struct({
  evidenceDirectory: directory,
  viewport: Schema.Struct({ width: positiveInt, height: positiveInt }),
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
const decoded = decodeConfig(settings)
Object.freeze(decoded.viewport)
export const suite = Object.freeze(decoded)
