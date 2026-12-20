import { Schema } from "effect"
import settings from "../../config/html-capture-errors.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^(\.\.\/){4}docs\/evidence\/issue-[1-9]\d*\/$/))
const schema = Schema.Struct({
  pointerTolerancePx: Schema.Number.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(1)),
  errorsDirectory: directory,
  pendingDirectory: directory,
  reasonsDirectory: directory,
}).check(Schema.makeFilter(({ errorsDirectory, pendingDirectory, reasonsDirectory }) =>
  new Set([errorsDirectory, pendingDirectory, reasonsDirectory]).size === 3 || "Use distinct evidence directories"))

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const config = Object.freeze(decodeConfig(settings))
