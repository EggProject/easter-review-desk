import { Schema } from "effect"
import settings from "../../config/app-routes.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const directory = Schema.String.check(Schema.isPattern(/^[\w-]+$/))
const schema = Schema.Struct({
  deskEvidence: directory,
  scrollEvidence: directory,
  archiveEvidence: directory,
  kindsEvidence: directory,
  syncEvidence: directory,
  stableSamples: positive,
  mobileWidth: positive,
  mobileHeight: positive,
  thumbTolerancePx: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))

export function evidenceUrl(directory: string): URL {
  return new URL(`../../../../docs/evidence/${directory}/`, import.meta.url)
}
