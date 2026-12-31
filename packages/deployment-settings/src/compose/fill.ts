import { Effect, Schema } from "effect"
import type { Settings } from "../settings.ts"

export class TemplateValueMissing extends Schema.TaggedError<TemplateValueMissing>()("TemplateValueMissing", {
  template: Schema.String,
  key: Schema.String,
}) {
  override get message() {
    return `${this.template}: a(z) ${this.key} értéke hiányzik`
  }
}

const placeholder = /\$\{([A-Z][A-Z0-9_]*)\}/g

// Fills every ${KEY} of a template. Keys that the running container resolves itself stay as written.
export const fillTemplate = Effect.fnUntraced(function* (
  config: Settings,
  template: string,
  text: string,
  values: Readonly<Record<string, string>>,
) {
  const missing = [...text.matchAll(placeholder)]
    .map((match) => match[1] ?? "")
    .find((key) => !(key in values) && !config.template.passthrough.includes(key))
  if (missing !== undefined) return yield* new TemplateValueMissing({ template, key: missing })
  return text.replace(placeholder, (whole, key: string) => values[key] ?? whole)
})
