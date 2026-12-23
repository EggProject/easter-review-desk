import { resolvePreference } from "@easter-review-desk/contract/http/preferences/resolve"
import { afterEach, expect, it } from "@effect/vitest"
import { runInNewContext } from "node:vm"
import { vi } from "vitest"
import { themeConfig } from "../src/config.ts"
import { themeSelection } from "../src/runtime/selection.ts"
import { createThemePreference } from "../src/runtime/theme-preference.ts"
import { themeBoot } from "../src/vite/boot.ts"

const { storageKey, modeStorageKey } = themeConfig
const ids = themeConfig.themes.map(({ id }) => id)

afterEach(() => {
  vi.unstubAllGlobals()
})

function page(theme: string | null, mode: string | null) {
  const values = new Map<string, string>()
  if (theme !== null) values.set(storageKey, theme)
  if (mode !== null) values.set(modeStorageKey, mode)
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const dataset: Record<string, string> = {}
  const media = Object.assign(new EventTarget(), { matches: false })
  const matchMedia = () => media
  vi.stubGlobal("document", { documentElement: { dataset } })
  vi.stubGlobal("window", { matchMedia })
  vi.stubGlobal("localStorage", storage)
  function boot(extension: boolean) {
    const attributes = {}
    runInNewContext(themeBoot(ids, extension ? "dark" : "system", extension), {
      document: { documentElement: { dataset: attributes } }, localStorage: storage, matchMedia,
    })
    return attributes
  }
  return { values, media, dataset, boot }
}

it("only accepts registered ids and known color preferences", () => {
  const { isTheme, isMode } = themeSelection(resolvePreference, ids, themeConfig.default, "system", false)
  for (const id of ids) expect(isTheme(id)).toBe(true)
  for (const mode of ["system", "dark", "light"]) expect(isMode(mode)).toBe(true)
  for (const invalid of ["", "auto", "other", 0, true, [], {}, null, undefined]) {
    expect(isTheme(invalid)).toBe(false)
    expect(isMode(invalid)).toBe(false)
  }
})

const defaults = { theme: themeConfig.default, mode: "light", systemMode: "" }
const unchosen = { theme: null, mode: null, language: null }
const classic = { theme: "klasszikus", mode: "dark" } as const
const selected = { theme: "eggproject", mode: "light" } as const
const classicPreferences = { ...classic, language: "hu" } as const
const selectedPreferences = { ...selected, language: "en" } as const

it.each([
  { cached: classic, server: selectedPreferences, expected: selected },
  { cached: selected, server: classicPreferences, expected: classic },
  { cached: classic, server: unchosen, expected: classic },
  { cached: classic, server: { ...unchosen, language: "en" } as const, expected: classic },
  { cached: classic, server: undefined, expected: classic },
  { cached: unchosen, server: undefined, expected: defaults },
  { cached: unchosen, server: unchosen, expected: defaults },
  { cached: { theme: "unknown", mode: "auto" }, server: unchosen, expected: defaults },
  { cached: { theme: "", mode: "" }, server: undefined, expected: defaults },
  { cached: classic, server: { theme: "missing", mode: null, language: null }, expected: classic },
  { cached: classic, server: { theme: null, mode: "system", language: null } as const, expected: { ...defaults, theme: classic.theme } },
])("boot and the runtime agree before and after the server read %#", ({ cached, server, expected }) => {
  const { boot, dataset } = page(cached.theme, cached.mode)
  const preference = createThemePreference("system", "web")
  const initial = boot(false)
  preference.apply(undefined)
  expect(dataset).toEqual(initial)
  preference.apply(server)
  expect(dataset).toEqual(expected)
  expect(boot(false)).toEqual(expected)
  preference.dispose()
})

it("applies edits synchronously and restores the exact prior cache, including absent entries", () => {
  const { values, dataset } = page(null, null)
  const preference = createThemePreference("system", "web")
  preference.apply(unchosen)
  const changed = vi.fn()
  const unsubscribe = preference.subscribe(changed)
  const cancel = preference.change({ theme: classic.theme })
  expect(values).toEqual(new Map([[storageKey, classic.theme]]))
  expect(dataset.theme).toBe(classic.theme)
  cancel()
  expect(dataset).toEqual(defaults)
  expect(values.size).toBe(0)
  expect(changed).toHaveBeenCalledTimes(2)
  unsubscribe()
  preference.apply(classicPreferences)
  const rollback = preference.change({ mode: "light" })
  expect(values.get(modeStorageKey)).toBe("light")
  expect(dataset.mode).toBe("light")
  rollback()
  expect(preference.getSnapshot()).toEqual(classic)
  expect(dataset).toEqual(classic)
  expect(values).toEqual(new Map([[storageKey, classic.theme], [modeStorageKey, classic.mode]]))
  expect(changed).toHaveBeenCalledTimes(2)
  const stale = preference.change({ mode: "light" })
  preference.clear()
  stale()
  expect(values.size).toBe(0)
  expect(dataset).toEqual(defaults)
  preference.dispose()
})

it("rolls back only the failed key after another tab changes the other preference", () => {
  const { values, dataset, boot } = page(classic.theme, classic.mode)
  const preference = createThemePreference("system", "web")
  preference.apply(undefined)
  const rollback = preference.change({ mode: "light" })
  // Another tab writes the theme. Its storage event reloads both fields in this tab.
  values.set(storageKey, selected.theme)
  preference.followStorage({ storageArea: localStorage, key: storageKey })
  expect(dataset).toEqual(selected)
  expect(rollback()).toBe(false)
  const restored = { theme: selected.theme, mode: classic.mode }
  expect(preference.getSnapshot()).toEqual(restored)
  expect(dataset).toEqual(restored)
  expect(boot(false)).toEqual(restored)
  preference.dispose()
})

it("never restores a stale mode when the other tab's event arrives before or after a failure", () => {
  const { values, dataset } = page(classic.theme, classic.mode)
  const preference = createThemePreference("system", "web")
  preference.apply(undefined)
  const rollback = preference.change({ mode: "light" })
  values.set(modeStorageKey, "system")
  rollback()
  expect(values.get(modeStorageKey)).toBe("system")
  preference.followStorage({ storageArea: localStorage, key: modeStorageKey })
  expect(preference.getSnapshot()).toEqual({ theme: classic.theme, mode: "system" })
  const stale = preference.change({ mode: "light" })
  values.set(modeStorageKey, "dark")
  preference.followStorage({ storageArea: localStorage, key: modeStorageKey })
  stale()
  expect(values.get(modeStorageKey)).toBe("dark")
  expect(dataset).toEqual(classic)
  preference.dispose()
})

it("accepts only the requested value and never rewrites another tab's choice on success", () => {
  const { values, dataset } = page(classic.theme, classic.mode)
  const preference = createThemePreference("system", "web")
  preference.apply(undefined)
  const complete = preference.change({ theme: selected.theme })
  values.set(modeStorageKey, selected.mode)
  expect(complete({ ...classicPreferences, theme: selected.theme })).toBe(true)
  expect(values.get(modeStorageKey)).toBe(selected.mode)
  preference.followStorage({ storageArea: localStorage, key: modeStorageKey })
  expect(dataset).toEqual(selected)
  const rejected = preference.change({ theme: classic.theme })
  expect(rejected(selectedPreferences)).toBe(false)
  expect(values.get(storageKey)).toBe(selected.theme)
  expect(dataset).toEqual(selected)
  preference.dispose()
})

it("a late failure cannot undo a new account's identical selection", () => {
  const { values, dataset } = page(classic.theme, classic.mode)
  const preference = createThemePreference("system", "web")
  preference.apply(undefined)
  const rollback = preference.change({ mode: "light" })
  preference.clear()
  preference.apply(selectedPreferences)
  rollback()
  expect(dataset).toEqual(selected)
  expect(values.get(modeStorageKey)).toBe(selected.mode)
  preference.dispose()
})

it("keeps the extension dark before connection and follows system mode after a successful empty read", () => {
  const { values, media, dataset, boot } = page(null, null)
  const preference = createThemePreference("dark", "extension")
  preference.apply(undefined)
  expect(dataset).toEqual({ theme: themeConfig.default, mode: "dark" })
  expect(boot(true)).toEqual(dataset)
  preference.apply(unchosen)
  expect(dataset).toEqual(defaults)
  expect(boot(true)).toEqual(defaults)
  media.matches = true
  media.dispatchEvent(new Event("change"))
  expect(dataset.mode).toBe("dark")
  preference.apply(selectedPreferences)
  expect(dataset).toEqual(selected)
  media.dispatchEvent(new Event("change"))
  expect(dataset).toEqual(selected)
  expect(boot(true)).toEqual(selected)
  preference.clear()
  expect(values.size).toBe(0)
  expect(dataset).toEqual({ theme: themeConfig.default, mode: "dark" })
  preference.apply(unchosen)
  preference.dispose()
  media.matches = false
  media.dispatchEvent(new Event("change"))
  expect(dataset.mode).toBe("dark")
})

it("still applies server settings and rollback when storage access is denied", () => {
  const { dataset } = page(null, null)
  vi.stubGlobal("localStorage", undefined)
  const preference = createThemePreference("system", "web")
  preference.apply(classicPreferences)
  expect(dataset).toEqual(classic)
  const rollback = preference.change({ mode: "system" })
  expect(dataset.mode).toBe("light")
  rollback()
  expect(dataset).toEqual(classic)
  preference.clear()
  expect(dataset).toEqual(defaults)
  preference.dispose()
})
