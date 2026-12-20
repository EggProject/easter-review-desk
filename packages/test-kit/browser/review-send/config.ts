import { Schema } from "effect"
import settings from "../../config/review-send.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w][\w-]*$/)),
  insecureHost: Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]{0,61}\.invalid$/)),
  resolver: Schema.Literal("--host-resolver-rules=MAP"),
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))
