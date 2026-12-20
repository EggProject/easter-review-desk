import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import input from "../../config/lifecycle-observation.json" with { type: "json" }

const suite = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^(?:\.\.\/){4}docs\/evidence\/(?:[\w-]+\/)*[\w-]+\.png$/)),
})

export const decodeSuite = Schema.decodeUnknownSync(suite, { onExcessProperty: "error" })
export const settings = Object.freeze(decodeSuite(input))
export const resolveEvidence = (path: string) => fileURLToPath(new URL(path, import.meta.url))
