import { Schema } from "effect"
import settings from "../../config/html-anchor.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const viewport = Schema.Struct({ width: positive, height: positive })
const distance = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))
const schema = Schema.Struct({
  evidenceDirectory: Schema.String.check(Schema.isPattern(/^[\w-][\w.-]*$/)),
  deviceScaleFactor: Schema.Literal(1),
  viewport,
  pinchViewport: viewport,
  minSelectorLength: positive,
  maxSelectorLength: positive,
  edgeTolerancePx: distance,
  minFrameWidthPx: positive,
  maxFrameWidthPx: positive,
  widthTolerancePx: distance,
  pinchScale: Schema.Finite.check(Schema.isGreaterThan(1)),
  resetScale: Schema.Literal(1),
  zoomLevels: Schema.NonEmptyArray(Schema.Finite.check(Schema.isBetween({ minimum: 0.25, maximum: 5 }))),
}).check(
  Schema.makeFilter((s) => s.minSelectorLength <= s.maxSelectorLength || "Invalid selector length range"),
  Schema.makeFilter((s) => s.minFrameWidthPx <= s.maxFrameWidthPx || "Invalid frame width range"),
  Schema.makeFilter((s) => new Set(s.zoomLevels).size === s.zoomLevels.length || "Duplicate zoom level"),
)

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
const decoded = decodeSettings(settings)
for (const value of Object.values(decoded)) Object.freeze(value)
export const options = Object.freeze(decoded)
export const evidence = new URL(`../../../../docs/evidence/${options.evidenceDirectory}/`, import.meta.url)
