import { fileURLToPath } from "node:url"
import { Schema } from "effect"
import settings from "../../config/image-crops.json" with { type: "json" }

const schema = Schema.Struct({
  evidence: Schema.String.check(Schema.isPattern(/^(?:[\w-]+\/)+[\w-]+\.png$/)),
})

export const decodeSettings = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })
export const suite = Object.freeze(decodeSettings(settings))

export function evidencePath(relative: string): string {
  return fileURLToPath(new URL(relative, new URL("../../../../docs/evidence/", import.meta.url)))
}
