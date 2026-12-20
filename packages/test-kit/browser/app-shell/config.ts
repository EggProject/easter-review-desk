import { Schema } from "effect"
import settings from "../../config/app-shell.json" with { type: "json" }

const schema = Schema.Struct({
  shellEvidence: Schema.String.check(Schema.isPattern(/^[\w-]+$/)),
  focusTabs: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  thumbHeightTolerancePx: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  thumbPositionTolerancePx: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  lightScheme: Schema.Literal("light"),
  darkScheme: Schema.Literal("dark"),
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))

export function evidenceUrl(directory: string): URL {
  return new URL(`../../../../docs/evidence/${directory}/`, import.meta.url)
}
