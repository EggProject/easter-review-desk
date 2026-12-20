import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/image-variants.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w-]+(?:\/[\w-]+)*$/)),
  boundsTolerance: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThan(1)),
  sliderLimitPercent: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(100)),
  shareTolerancePoints: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(100)),
  minRedrawShift: Schema.Number.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThan(1)),
  markDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  drawSteps: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  sliderSteps: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
})

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))

export function evidencePath(relative: string): string {
  return fileURLToPath(new URL(relative, new URL("../../../../docs/evidence/", import.meta.url)))
}
