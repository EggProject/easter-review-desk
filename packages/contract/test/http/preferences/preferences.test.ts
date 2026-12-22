import { expect, it } from "@effect/vitest"
import { isPreferences, isPreferencesPatch } from "../../../src/http/preferences/preferences.ts"

it("accepts full preferences and any non-empty subset of chosen values for a patch", () => {
  for (const mode of ["system", "light", "dark"]) {
    expect(isPreferencesPatch({ mode })).toBe(true)
    expect(isPreferences({ mode, theme: null })).toBe(true)
    for (const theme of ["eggproject", "klasszikus", "theme-2"]) {
      expect(isPreferences({ mode, theme })).toBe(true)
      expect(isPreferences({ mode: null, theme })).toBe(true)
      expect(isPreferencesPatch({ theme })).toBe(true)
      expect(isPreferencesPatch({ mode, theme })).toBe(true)
    }
  }
  expect(isPreferences({ mode: null, theme: null })).toBe(true)
})

it("rejects malformed, incomplete or extended values before reading or writing", () => {
  const chosen = { mode: "dark", theme: "eggproject" }
  for (const value of [
    null, undefined, "dark", 1, true, [], {}, { ...chosen, other: 1 },
    ...[undefined, 1, false, {}, [], "", "Auto", "auto"].map((mode) => ({ ...chosen, mode })),
    ...[undefined, 1, false, {}, [], "", "A", "1a", "a-", "a--b", "a b"].map((theme) => ({ ...chosen, theme })),
  ]) {
    expect(isPreferences(value)).toBe(false)
    expect(isPreferencesPatch(value)).toBe(false)
  }
  for (const value of [{ mode: "light" }, { theme: "eggproject" }]) expect(isPreferences(value)).toBe(false)
  for (const value of [{ mode: null }, { theme: null }, { ...chosen, mode: null }, { ...chosen, theme: null }]) {
    expect(isPreferencesPatch(value)).toBe(false)
  }
})
