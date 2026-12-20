import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/image-marks.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w-]+(?:\/[\w-]+)*$/)),
  frameTolerancePx: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  relativeTolerance: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThan(1)),
  savedDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
})

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))

export function evidencePath(relative: string): string {
  return fileURLToPath(new URL(relative, new URL("../../../../docs/evidence/", import.meta.url)))
}
