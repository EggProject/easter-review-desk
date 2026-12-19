import { Schema } from "effect"
import settings from "../../config.json" with { type: "json" }

// No keys are valid until their consumers migrate.
const configSchema = Schema.Record(Schema.String, Schema.Never)
export const decodeConfig = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })
export const config = Object.freeze(decodeConfig(settings))
