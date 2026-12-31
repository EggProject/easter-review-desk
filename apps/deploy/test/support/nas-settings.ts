import { readFileSync } from "node:fs"
import { parseEnvFile } from "@easter-review-desk/deployment-settings/deployment-settings"

const example = readFileSync(new URL("../../docker/nas.env.example", import.meta.url), "utf8")

// The example settings with some keys replaced, removed (undefined) or added.
export function nasSettings(changes: Readonly<Record<string, string | undefined>> = {}): string {
  const values = new Map(parseEnvFile(example).values)
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined) values.delete(key)
    else values.set(key, value)
  }
  return [...values].map(([key, value]) => `${key}=${/[\s#]/.test(value) ? JSON.stringify(value) : value}`).join("\n") + "\n"
}

export const exampleValues = parseEnvFile(example).values
export const exampleText = example
