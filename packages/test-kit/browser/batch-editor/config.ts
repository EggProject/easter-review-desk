import { Schema } from "effect"
import settings from "../../config/batch-editor.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w][\w-]*$/)),
  stackedWidth: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  stackedHeight: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))
