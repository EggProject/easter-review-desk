import { config as shared } from "@easter-review-desk/browser-harness/config"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/live-page-marks.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const schema = Schema.Struct({
  evidenceIssue: positive,
  dragSteps: positive,
  width: positive,
  height: positive,
  panelWidth: positive,
  scale: Schema.Literal(1),
  markDigits: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  headerDigits: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
}).check(
  Schema.makeFilter((value) => value.panelWidth < value.width || "Panel must leave space for the page"),
)

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))
export const viewport = Object.freeze({ width: suite.width, height: suite.height })
export const evidenceUrl = new URL(`../../../../docs/evidence/issue-${String(suite.evidenceIssue)}/`, import.meta.url)
export const product = fileURLToPath(new URL("../../../../apps/extension/", import.meta.url))
export const extension = join(product, shared.extensionBuild)
