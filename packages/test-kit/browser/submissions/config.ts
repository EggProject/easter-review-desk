import { Schema } from "effect"
import settings from "../../config/submissions.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const schema = Schema.Struct({
  evidenceIssue: positive,
  colorScheme: Schema.Literal("light"),
  animations: Schema.Literal("disabled"),
  ageMinutes: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 59 })),
  screenBase: Schema.String.check(Schema.isPattern(/^\/[a-z][a-z0-9-]*\/$/)),
  width: positive,
  height: positive,
  maxErrorPx: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(1)),
})

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))
export const viewport = Object.freeze({ width: suite.width, height: suite.height })
export const evidenceUrl = new URL(`../../../../docs/evidence/issue-${String(suite.evidenceIssue)}/`, import.meta.url)
