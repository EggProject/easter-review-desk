import { Schema } from "effect"
import settings from "../../config/frame-messages.json" with { type: "json" }

const positiveInt = Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0))
const directory = Schema.String.check(Schema.isPattern(/^(\.\.\/){4}docs\/evidence\/issue-[1-9]\d*\/$/))
const schema = Schema.Struct({
  historyExcludedArgument: Schema.String.check(Schema.isPattern(/^--[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)),
  rectangleTolerancePx: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(1)),
  pointerSteps: positiveInt,
  width: positiveInt,
  height: positiveInt,
  deviceScaleFactor: Schema.Number.check(Schema.isFinite(), Schema.isGreaterThan(0)),
  colorScheme: Schema.Literals(["light", "dark", "no-preference"]),
  evidenceDirectory: directory,
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const config = Object.freeze(decodeConfig(settings))
export const viewport = Object.freeze({ width: config.width, height: config.height })
