import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { Option, Schema } from "effect"

const Revision = Schema.Struct({
  account: Schema.Natural,
  theme: Schema.Natural,
  mode: Schema.Natural,
  language: Schema.optionalKey(Schema.Natural),
})
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Revision), { onExcessProperty: "error" })
const initial = { account: 0, theme: 0, mode: 0, language: 0 }

export function readPreferenceRevision() {
  try {
    const stored = localStorage.getItem(themeConfig.preferenceRevisionKey)
    if (stored === null) return initial
    // Older tabs have written only account, theme and mode counters.
    return { ...initial, ...Option.getOrElse(decode(stored), () => initial) }
  } catch {
    return undefined
  }
}

export function advancePreferenceRevision(field: keyof typeof initial, current = readPreferenceRevision()) {
  if (!current) return
  const next = { ...current, [field]: (current[field] + 1) % Number.MAX_SAFE_INTEGER }
  try {
    localStorage.setItem(themeConfig.preferenceRevisionKey, JSON.stringify(next))
    return next
  } catch {
    return undefined
  }
}
