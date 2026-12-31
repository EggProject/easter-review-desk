import type { Settings } from "../settings.ts"
import { fieldProblem } from "./nas-config.ts"
import { isNasKey, type NasKey } from "./nas-fields.ts"

const placeholder = /\$\{([A-Z][A-Z0-9_]*)\}/g

// The value offered for a key: its config.json default with each ${KEY} filled from the values known so far.
// A default that is incomplete or fails the key's check is not offered.
export function defaultFor(config: Settings, key: NasKey, known: ReadonlyMap<NasKey, string>): string | undefined {
  const template = config.defaults[key]
  if (template === undefined) return undefined
  const filled = template.replace(placeholder, (whole, name: string) => (isNasKey(name) ? known.get(name) : undefined) ?? whole)
  return filled.includes("${") || fieldProblem(config, key, filled) !== undefined ? undefined : filled
}
