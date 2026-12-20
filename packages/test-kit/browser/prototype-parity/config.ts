import { join } from "node:path"
import { Schema } from "effect"
import settings from "../../config/prototype-parity.json" with { type: "json" }
import { config } from "../../src/config.ts"

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const count = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0))
const tolerance = Schema.Finite.check(Schema.isGreaterThan(0))
const viewportSchema = Schema.Struct({ width: positive, height: positive })
const digest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))
const schema = Schema.Struct({
  bufferExtraBytes: count,
  evidenceDirectory: Schema.String.check(Schema.isPattern(/^[\w-][\w.-]*$/)),
  locale: Schema.String.check(Schema.makeFilter((value) => {
    try {
      return Intl.DateTimeFormat.supportedLocalesOf(value).length === 1
    } catch {
      return false
    }
  })),
  timezoneId: Schema.String.check(Schema.makeFilter((zone) =>
    zone === "UTC" || Intl.supportedValuesOf("timeZone").includes(zone))),
  headless: Schema.Literal(false),
  colorScheme: Schema.Literals(["light", "dark"]),
  screenshot: Schema.Struct({ animations: Schema.Literal("disabled"), scale: Schema.Literal("device") }),
  chrome: Schema.Struct({
    ignore: Schema.Literal("--disable-extensions"),
    debugging: Schema.Literal("--enable-unsafe-extension-debugging"),
    scale: Schema.Literal("--force-device-scale-factor"),
    raster: Schema.Literal("--disable-partial-raster"),
    hinting: Schema.Tuple([
      Schema.Literal("--font-render-hinting=none"), Schema.Literal("--font-render-hinting=slight"),
      Schema.Literal("--font-render-hinting=full"), Schema.Literal("--disable-lcd-text"),
    ]),
  }),
  capture: viewportSchema,
  mobile: viewportSchema,
  marks: viewportSchema,
  submissions: viewportSchema,
  stacked: viewportSchema,
  sampleHeight: positive,
  wheel: Schema.Struct({ deltaY: positive, steps: positive }),
  steps: Schema.Struct({
    batch: positive, review: positive, scroll: positive, mark: positive, image: positive, variant: positive,
  }),
  mergeRows: count,
  differenceSamples: count,
  ancestorLimit: positive,
  repetitions: positive.check(Schema.isGreaterThan(1)),
  changedRgbDistance: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3 * 255 })),
  dividerDistance: count,
  frameTolerance: tolerance,
  thumbTolerance: tolerance,
  sliderHits: positive,
  differenceHits: positive,
  previewHeight: positive,
  pictureHeight: positive,
  headerGap: count,
  panelDigest: digest,
  geistFaces: Schema.Struct({
    "geist-cyrillic-ext-wght-normal": digest,
    "geist-cyrillic-wght-normal": digest,
    "geist-latin-ext-wght-normal": digest,
    "geist-latin-wght-normal": digest,
    "geist-vietnamese-wght-normal": digest,
  }),
}).check(Schema.makeFilter((value) =>
  value.pictureHeight <= value.previewHeight || "Picture exceeds bordered preview"))

const decode = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })

export function decodeParity(input: unknown) {
  const value = decode(input)
  Object.freeze(value.chrome.hinting)
  for (const section of Object.values(value)) Object.freeze(section)
  return Object.freeze(value)
}

export const parity = decodeParity(settings)
export const { viewport, deviceScaleFactor: scale } = config.browser
export const scaleArgument = `${parity.chrome.scale}=${String(scale)}`
export const evidenceRoot = join(import.meta.dirname, "../../../../docs/evidence", parity.evidenceDirectory)
export const htmlEvidence = join(evidenceRoot, "html-extension")

export function pngSize(size: typeof viewport) {
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }
}

export const desktop = Object.freeze(pngSize(viewport))
