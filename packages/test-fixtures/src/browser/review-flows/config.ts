import { Schema } from "effect"
import { config } from "@easter-review-desk/browser-harness/config"
import settings from "../../../config/review-flows.json" with { type: "json" }

const positive = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const count = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThanOrEqualTo(0))
const tolerance = Schema.Finite.check(Schema.isGreaterThan(0))
const viewportSchema = Schema.Struct({ width: positive, height: positive })
const schema = Schema.Struct({
  bufferExtraBytes: count,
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
  mobile: viewportSchema,
  steps: Schema.Struct({ batch: positive, review: positive, mark: positive, image: positive, variant: positive }),
  changedRgbDistance: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 3 * 255 })),
  dividerDistance: count,
  thumbTolerance: tolerance,
  sliderHits: positive,
  differenceHits: positive,
})

const decode = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })

export function decodeFlows(input: unknown) {
  const value = decode(input)
  for (const section of Object.values(value)) Object.freeze(section)
  return Object.freeze(value)
}

export const flows = decodeFlows(settings)
export const { viewport, deviceScaleFactor: scale } = config.browser
