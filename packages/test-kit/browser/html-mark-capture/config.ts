import { Schema } from "effect"
import settings from "../../config/html-mark-capture.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const viewport = Schema.Struct({ width: positive, height: positive })
const distance = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))
const schema = Schema.Struct({
  evidenceDirectory: Schema.String.check(Schema.isPattern(/^[\w-][\w.-]*$/)),
  deviceScaleFactor: Schema.Literal(1),
  viewport,
  zoomViewport: viewport,
  shortViewport: viewport,
  mobileViewport: viewport,
  colorScheme: Schema.Literals(["light", "dark"]),
  precision: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  cropTolerancePx: distance,
  selectionSteps: positive,
  cancelSteps: positive,
  screenshotScale: Schema.Literals(["css", "device"]),
  animations: Schema.Literal("disabled"),
  disableLogger: Schema.Boolean,
  logLevel: Schema.Literals(["warn", "info", "error", "silent"]),
}).check(
  Schema.makeFilter((s) => s.zoomViewport.width === s.viewport.width * 1.5 || "Expected 150% capture width"),
  Schema.makeFilter((s) => s.mobileViewport.width < 390 || "Mobile viewport must clip the 390 px frame"),
  Schema.makeFilter((s) => s.shortViewport.height < s.viewport.height && s.mobileViewport.width < s.viewport.width ||
    "Expected shorter and narrower capture viewports"),
)

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
const decoded = decodeSettings(settings)
for (const value of Object.values(decoded)) Object.freeze(value)
export const options = Object.freeze(decoded)
export const evidence = new URL(`../../../../docs/evidence/${options.evidenceDirectory}/`, import.meta.url)
