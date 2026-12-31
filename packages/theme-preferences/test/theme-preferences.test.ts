import { createThemePreference } from "@easter-review-desk/theme-preferences/theme-preferences"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { afterEach, expect, it, vi } from "vitest"

afterEach(() => {
  vi.unstubAllGlobals()
})

it.each(["web", "extension"] as const)("isolates an obsolete theme from the saved mode on %s", target => {
  const dataset = {}
  const values = new Map([[themeConfig.storageKey, "klasszikus"], [themeConfig.modeStorageKey, "light"]])
  const setItem = vi.fn()
  vi.stubGlobal("document", { documentElement: { dataset } })
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key), setItem })
  const preferences = createThemePreference("dark", target)
  try {
    preferences.apply(undefined)
    expect(dataset).toEqual({ theme: "eggproject", mode: "light" })
    preferences.apply({ theme: "klasszikus", mode: null, language: "en" })
    for (const theme of ["klasszikus", "probe", ""]) {
      expect(() => preferences.change({ theme })).toThrow(RangeError)
    }
    expect(preferences.getSnapshot()).toEqual({ theme: "eggproject", mode: "light" })
    expect(setItem).not.toHaveBeenCalled()
  } finally {
    preferences.dispose()
  }
})
