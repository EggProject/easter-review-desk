import { Schema } from "effect"
import input from "../../config/prototype.json" with { type: "json" }

const fixture = Schema.Struct({
  webBuild: Schema.String.check(Schema.isPattern(/^(?:\.\.\/){4}apps\/web\/(?:[\w-]+\/)+$/)),
})

export const decodePrototype = Schema.decodeUnknownSync(fixture, { onExcessProperty: "error" })
export const prototypeDist = (settings: typeof fixture.Type) => new URL(settings.webBuild, import.meta.url)
export const prototypeSettings = Object.freeze(decodePrototype(input))
