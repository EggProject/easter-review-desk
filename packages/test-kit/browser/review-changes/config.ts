import { Schema } from "effect"
import settings from "../../config/review-changes.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w][\w-]*$/)),
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))
