import { Schema } from "effect"
import settings from "../../config/decision-panel.json" with { type: "json" }

const directory = Schema.String.check(Schema.isPattern(/^[\w-]+$/))
const schema = Schema.Struct({
  panelEvidence: directory,
  factsEvidence: directory,
  outputDirectory: directory.check(Schema.makeFilter((name) => name.toLowerCase() !== "node_modules" || "Reserved dependency directory")),
  emptyOutDir: Schema.Boolean,
})

export const decodeSuite = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSuite(settings))

export function evidenceUrl(directory: string): URL {
  return new URL(`../../../../docs/evidence/${directory}/`, import.meta.url)
}
