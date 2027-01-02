import { Schema } from "effect"
import input from "../../config/i18n-screens.json" with { type: "json" }
import { fixtureFields } from "@easter-review-desk/browser-harness/browser/i18n/collect"

const text = Schema.NonEmptyString
const dimension = Schema.Int.check(Schema.isGreaterThan(0))
const viewport = Schema.Struct({ width: dimension, height: dimension })
const locale = Schema.Struct({ locale: text, linux: text })
const fixture = Schema.Union([
  text, Schema.Struct({ text, field: Schema.Literals(fixtureFields) }),
])
export type Fixture = typeof fixture.Type
const configuration = Schema.Struct({
  controlRasterizationFlag: text,
  reviewWideWidth: dimension,
  extension: Schema.Struct({
    stackedReviewHeight: dimension,
    panel: viewport,
    shortPanel: viewport,
    locales: Schema.Struct({ hu: locale, en: locale }),
    notes: Schema.Tuple([text, text]),
  }),
  numbers: Schema.NonEmptyArray(Schema.Number),
  fixtures: Schema.Record(text, Schema.NonEmptyArray(fixture)),
})

export const settings = Schema.decodeUnknownSync(configuration, { onExcessProperty: "error" })(input)
export const extensionSettings = settings.extension
export function fixtureTexts(...sources: (keyof typeof input.fixtures)[]): Fixture[] {
  return sources.flatMap(source => settings.fixtures[source] ?? [])
}
