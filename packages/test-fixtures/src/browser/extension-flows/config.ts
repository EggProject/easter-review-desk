import { Schema } from "effect"
import { config } from "@easter-review-desk/browser-harness/config"
import settings from "../../../config/extension-flows.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const count = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0))
const tolerance = Schema.Finite.check(Schema.isGreaterThan(0))
const viewportSchema = Schema.Struct({ width: positive, height: positive })
const digest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const schema = Schema.Struct({
  locale: Schema.String.check(Schema.makeFilter((value) => {
    try {
      return Intl.DateTimeFormat.supportedLocalesOf(value).length === 1
    } catch {
      return false
    }
  })),
  timezoneId: Schema.String.check(Schema.makeFilter((zone) =>
    zone === "UTC" || Intl.supportedValuesOf("timeZone").includes(zone))),
  colorScheme: Schema.Literals(["light", "dark"]),
  screenshot: Schema.Struct({ animations: Schema.Literal("disabled"), scale: Schema.Literal("device") }),
  stacked: viewportSchema,
  headless: Schema.Literal(false),
  chrome: Schema.Struct({
    ignore: Schema.Literal("--disable-extensions"),
    debugging: Schema.Literal("--enable-unsafe-extension-debugging"),
    scale: Schema.Literal("--force-device-scale-factor"),
    hinting: Schema.Tuple([
      Schema.Literal("--font-render-hinting=none"), Schema.Literal("--font-render-hinting=slight"),
      Schema.Literal("--font-render-hinting=full"), Schema.Literal("--disable-lcd-text"),
    ]),
  }),
  capture: viewportSchema,
  marks: viewportSchema,
  submissions: viewportSchema,
  sampleHeight: positive,
  wheel: Schema.Struct({ deltaY: positive, steps: positive }),
  steps: Schema.Struct({ scroll: positive }),
  mergeRows: count,
  ancestorLimit: positive,
  repetitions: positive.check(Schema.isGreaterThan(1)),
  frameTolerance: tolerance,
  previewHeight: positive,
  pictureHeight: positive,
  headerGap: count,
  panelDigest: digest,
}).check(Schema.makeFilter((value) =>
  value.pictureHeight <= value.previewHeight || "Picture exceeds bordered preview"))

const decode = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })

export function decodeFlows(input: unknown) {
  const value = decode(input)
  Object.freeze(value.chrome.hinting)
  for (const section of Object.values(value)) Object.freeze(section)
  return Object.freeze(value)
}

export const flows = decodeFlows(settings)
export const { viewport, deviceScaleFactor: scale } = config.browser
export const scaleArgument = `${flows.chrome.scale}=${String(scale)}`

export function pngSize(size: typeof viewport) {
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }
}

export const desktop = Object.freeze(pngSize(viewport))
