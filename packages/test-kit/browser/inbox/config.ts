import { Schema } from "effect"
import settings from "../../config/inbox.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^[\w-]+$/))
const schema = Schema.Struct({
  inboxEvidence: directory,
  layoutEvidence: directory,
  factsEvidence: directory,
  bundlePrefix: Schema.String.check(Schema.isPattern(/^\.?[\w-]+-$/)),
  configLoader: Schema.Literals(["bundle", "runner", "native"]),
  emptyOutDir: Schema.Boolean,
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))

export function evidenceUrl(directory: string): URL {
  return new URL(`../../../../docs/evidence/${directory}/`, import.meta.url)
}
