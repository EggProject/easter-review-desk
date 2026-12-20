import { Schema } from "effect"
import settings from "../../config/html-viewer.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const viewport = Schema.Struct({ width: positive, height: positive })
const distance = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))
const schema = Schema.Struct({
  evidenceDirectory: Schema.String.check(Schema.isPattern(/^[\w-][\w.-]*$/)),
  deviceScaleFactor: Schema.Literal(1),
  viewport,
  colorScheme: Schema.Literals(["light", "dark"]),
  fitTolerancePx: distance,
  documentTolerancePx: distance,
  panelTolerancePx: distance,
  minOverflowPx: distance,
  scrollTolerancePx: distance,
  dragPx: positive,
  dragSteps: positive,
  minRatioChange: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThan(0.55)),
}).check(
  Schema.makeFilter((s) => s.viewport.width >= 900 || "Expected desktop layout"),
  Schema.makeFilter((s) => s.scrollTolerancePx < s.minOverflowPx || "Scroll tolerance hides overflow"),
)

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
const decoded = decodeSettings(settings)
for (const value of Object.values(decoded)) Object.freeze(value)
export const options = Object.freeze(decoded)
export const evidence = new URL(`../../../../docs/evidence/${options.evidenceDirectory}/`, import.meta.url)
