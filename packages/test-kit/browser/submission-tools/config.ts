import { Schema } from "effect"
import settings from "../../config/submission-tools.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const schema = Schema.Struct({
  evidenceIssue: positive,
  width: positive,
  height: positive,
})

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))
export const viewport = Object.freeze({ width: suite.width, height: suite.height })
export const evidenceUrl = new URL(`../../../../docs/evidence/issue-${String(suite.evidenceIssue)}/`, import.meta.url)
