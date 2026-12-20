import { Schema } from "effect"
import settings from "../../config/decision-history.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^[\w-]+$/))
const schema = Schema.Struct({
  historyEvidence: directory,
  filterEvidence: directory,
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))

export function evidenceUrl(directory: string): URL {
  return new URL(`../../../../docs/evidence/${directory}/`, import.meta.url)
}
