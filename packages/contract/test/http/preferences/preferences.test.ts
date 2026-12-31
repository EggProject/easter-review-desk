import { expect, it } from "@effect/vitest"
import { isPreferences, isPreferencesPatch } from "@easter-review-desk/http-contract/preferences/preferences"

it("accepts full preferences and any non-empty subset of chosen values for a patch", () => {
  for (const language of [null, "hu", "en"]) {
    for (const mode of [null, "system", "light", "dark"]) {
      for (const theme of [null, "eggproject", "klasszikus", "theme-2"]) {
        const response = { mode, theme, language }
        expect(isPreferences(response)).toBe(true)
        const patch = Object.fromEntries(Object.entries(response).filter(([, value]) => value !== null))
        expect(isPreferencesPatch(patch)).toBe(mode !== null || theme !== null || language !== null)
      }
    }
  }
})

it("rejects malformed, incomplete or extended values before reading or writing", () => {
  const chosen = { mode: "dark", theme: "eggproject", language: "hu" }
  for (const value of [
    null, undefined, "dark", 1, true, [], {}, { ...chosen, other: 1 },
    ...[undefined, 1, false, {}, [], "", "de", "HU", "en-US", " hu", "en "].map((language) => ({ ...chosen, language })),
    ...[undefined, 1, false, {}, [], "", "Auto", "auto"].map((mode) => ({ ...chosen, mode })),
    ...[undefined, 1, false, {}, [], "", "A", "1a", "a-", "a--b", "a b"].map((theme) => ({ ...chosen, theme })),
  ]) {
    expect(isPreferences(value)).toBe(false)
    expect(isPreferencesPatch(value)).toBe(false)
  }
  for (const value of [
    { mode: "light" }, { theme: "eggproject" }, { language: "en" },
    { mode: "light", theme: "eggproject" }, { mode: "light", language: "en" }, { theme: "eggproject", language: "en" },
  ]) expect(isPreferences(value)).toBe(false)
  for (const value of [
    { mode: null }, { theme: null }, { language: null },
    { ...chosen, mode: null }, { ...chosen, theme: null }, { ...chosen, language: null },
  ]) {
    expect(isPreferencesPatch(value)).toBe(false)
  }
})
