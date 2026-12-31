import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/image-pair.json" with { type: "json" }
import { config } from "@easter-review-desk/browser-harness/config"

const count = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const positive = Schema.Finite.check(Schema.isGreaterThan(0))
const nonnegative = Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0))
const ratio = positive.check(Schema.isLessThan(1))
const contrast = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 254 }))
const channel = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 255 }))
const percent = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 }))

const schema = Schema.Struct({
  evidenceDirectory: Schema.String.check(Schema.isPattern(/^(?:\.\.\/)*(?:[\w-][\w.-]*\/)+$/)),
  colorScheme: Schema.Literals(["light", "dark", "no-preference"]),
  build: Schema.Struct({
    outputFlag: Schema.Literal("--outDir"),
    directory: Schema.String.check(Schema.isPattern(/^(?!node_modules$)[\w-]+$/i)),
    cleanFlag: Schema.Literal("--emptyOutDir"),
  }),
  viewport: Schema.Struct({
    height: count, wide: count, desktop: count, wrapped: count, warning: count, mobile: count,
  }).check(Schema.makeFilter(({ wide, desktop, wrapped, warning, mobile }) =>
    wide > desktop && desktop > wrapped && wrapped > mobile && warning < config.browser.viewport.width
      || "Expected descending resize widths and a reduced warning width")),
  drag: Schema.Struct({
    segmentSteps: count, insetPx: nonnegative, centeredSteps: count,
    dividerMinPercent: percent, dividerMaxPercent: percent, handlePx: positive,
    draftRatio: ratio, savedRatio: ratio, frameRatio: ratio,
  }).check(Schema.makeFilter(({ dividerMinPercent, dividerMaxPercent }) =>
    dividerMinPercent < 75 && dividerMaxPercent > 75 || "Bounds must bracket the three-quarter drag")),
  fade: Schema.Struct({
    greenOverRed: contrast, greenOverBlue: contrast,
    backgroundRgb: Schema.Tuple([channel, channel, channel]),
  }),
  layout: Schema.Struct({
    sideTop: positive, stackLeft: positive, sideOrder: nonnegative, stackOrder: nonnegative,
    warningOverlap: nonnegative, imageWidth: positive, fitWidth: positive, fitGap: positive,
    differenceWidth: positive, headerOverlap: nonnegative, toolbarOverflow: nonnegative, panelOverlap: nonnegative,
  }),
  scroll: Schema.Struct({
    overflow: nonnegative, pictureY: count, pictureX: count, parentY: count,
    parentMin: nonnegative, shiftMin: nonnegative,
  }).check(Schema.makeFilter(({ parentY, parentMin, shiftMin }) =>
    parentY > Math.max(parentMin, shiftMin) || "Scroll must exceed both minimum movements")),
  centered: Schema.Struct({
    heightError: nonnegative, scrollError: nonnegative, imageDrift: positive, cardOffset: positive,
  }),
  sticky: Schema.Struct({
    drawableMin: nonnegative, cardOffset: positive, imageDrift: positive,
    bottomGap: nonnegative, cardOverflow: nonnegative, frameGapError: nonnegative,
    coveredShiftMin: nonnegative, sideShiftMin: nonnegative,
    scrollY: count, resizeScrollY: count, navigationScrollY: count,
    stepCount: count, stepY: count, stepShiftMin: nonnegative, edgeInset: nonnegative, drawStart: nonnegative,
  }).check(Schema.makeFilter(({ stepY, stepShiftMin }) =>
    stepY > stepShiftMin || "Small scroll must exceed minimum movement")),
}).check(Schema.makeFilter(({ sticky, viewport }) =>
  viewport.height > sticky.drawStart + sticky.edgeInset + sticky.drawableMin || "Insufficient drawing height"))

const decode = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })

export function decodeImagePair(input: unknown) {
  const values = decode(input)
  Object.freeze(values.fade.backgroundRgb)
  for (const section of Object.values(values)) {
    if (typeof section === "object") Object.freeze(section)
  }
  return Object.freeze(values)
}

export const imagePair = decodeImagePair(settings)

export function evidencePath(values: typeof imagePair) {
  return fileURLToPath(new URL(values.evidenceDirectory, import.meta.url))
}
