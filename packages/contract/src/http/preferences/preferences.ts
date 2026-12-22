import { Result, Schema, Struct } from "effect"
import { preferenceFields } from "./fields.ts"

export { ThemeId, ThemeMode } from "./fields.ts"

export const preferencesPath = "/api/preferences"
export const Preferences = Schema.Struct(Struct.map(preferenceFields, Schema.NullOr))
export type Preferences = typeof Preferences.Type

export const PreferencesPatch = Schema.Struct(Struct.map(preferenceFields, Schema.optionalKey))
  .check(Schema.isMinProperties(1))
export type PreferencesPatch = typeof PreferencesPatch.Type

const decodePreferences = Schema.decodeUnknownResult(Preferences, { onExcessProperty: "error" })
const decodePatch = Schema.decodeUnknownResult(PreferencesPatch, { onExcessProperty: "error" })

export function isPreferences(value: unknown): value is Preferences {
  return Result.isSuccess(decodePreferences(value))
}

export function isPreferencesPatch(value: unknown): value is PreferencesPatch {
  return Result.isSuccess(decodePatch(value))
}
