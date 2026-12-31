import { Schema } from "effect"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"

export const ThemeId = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/))
export const ThemeMode = Schema.Literals(["system", "light", "dark"])

export const preferenceFields = { theme: ThemeId, mode: ThemeMode, language: Language }
