import { Schema } from "effect"
import settings from "../../config/batch-results.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w][\w-]*$/)),
  ellipseDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))
