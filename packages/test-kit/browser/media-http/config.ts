import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import input from "../../config/media-http.json" with { type: "json" }

const decibels = Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0))
const suite = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^(?:\.\.\/){4}docs\/evidence\/(?:[\w-]+\/)*[\w-]+\.png$/)),
  neighborMaxDb: decibels,
  seekDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  selectedMinDb: decibels,
}).check(Schema.makeFilter(({ selectedMinDb, neighborMaxDb }) =>
  selectedMinDb > neighborMaxDb || "Selected frame quality must exceed neighboring quality"))

export const decodeSuite = Schema.decodeUnknownSync(suite, { onExcessProperty: "error" })
export const settings = Object.freeze(decodeSuite(input))
export const resolveEvidence = (path: string) => fileURLToPath(new URL(path, import.meta.url))
