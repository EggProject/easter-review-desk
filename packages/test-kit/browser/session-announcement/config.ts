import { Schema } from "effect"
import settings from "../../config/session-announcement.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+$/))
const assignmentBase = Schema.String.check(Schema.isPattern(/^\/(?!api\/|assets\/|probe\/)(?:[\w-]+\/)+$/))
const schema = Schema.Struct({
  viewportHeight: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  assignmentBase,
  evidenceDirectory: directory,
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeConfig(settings))
