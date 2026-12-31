import { Schema } from "effect"
import settings from "../../../config/server-restart.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+$/))
const screenshot = Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+[\w-]+\.png$/))
const schema = Schema.Struct({
  prototypeMaxBufferBytes: Schema.Number.check(Schema.isInt32(), Schema.isGreaterThan(0)),
  correctionScreenshot: screenshot,
  restartDirectory: directory,
  videoDirectory: directory,
})

export const decodeConfig = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeConfig(settings))
