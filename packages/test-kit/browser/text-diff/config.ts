import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/text-diff.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^[\w-]+(?:\/[\w-]+)*$/)),
  saveEvidence: Schema.String.check(Schema.isPattern(/^[\w-]+(?:\/[\w-]+)*$/)),
  buttonTolerancePx: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThanOrEqualTo(0)),
  maxPresses: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  selectionSteps: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
})

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))

export function evidencePath(relative: string): string {
  return fileURLToPath(new URL(relative, new URL("../../../../docs/evidence/", import.meta.url)))
}
