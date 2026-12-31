import { afterEach, expect, it } from "@effect/vitest"
import { runInNewContext } from "node:vm"
import { vi } from "vitest"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { darkQuery, followSystemMode } from "@easter-review-desk/theme-preferences/mode"
import { themeBoot, type InitialMode } from "@easter-review-desk/theme-boot/vite/boot"

afterEach(() => {
  vi.unstubAllGlobals()
})

function boot(initialMode: InitialMode, dark: boolean, stored: string | null, external = false) {
  const dataset: Record<string, string> = {}
  const ids = [...themeConfig.themes.map(({ id }) => id), "sample"]
  const getItem = vi.fn(() => stored)
  const matchMedia = vi.fn(() => ({ matches: dark }))
  runInNewContext(themeBoot(ids, initialMode, external), {
    document: { documentElement: { dataset } }, localStorage: { getItem }, matchMedia,
  })
  expect(getItem).toHaveBeenCalledWith(themeConfig.storageKey)
  return dataset
}

it("uses the registered theme and configured web mode before the main script", () => {
  for (const dark of [true, false]) {
    expect(boot("system", dark, "sample")).toMatchObject({ theme: "sample", mode: dark ? "dark" : "light" })
    for (const mode of ["light", "dark"] as const) {
      expect(boot(mode, dark, "sample")).toEqual({ theme: "sample", mode })
    }
    for (const stored of [null, "", "unknown", "__proto__"]) {
      expect(boot("dark", dark, stored, true)).toEqual({ theme: themeConfig.default, mode: "dark" })
    }
    expect(boot("dark", dark, "sample", true)).toMatchObject({ theme: "sample", mode: dark ? "dark" : "light" })
  }
})

it("falls back safely when the origin denies access to storage", () => {
  const dataset = {}
  runInNewContext(themeBoot([themeConfig.default], "light", false), {
    document: { documentElement: { dataset } },
    get localStorage() { throw new Error("storage unavailable") },
  })
  expect(dataset).toEqual({ theme: themeConfig.default, mode: "light" })
})

it("tracks the current system mode and later changes only when requested, until unsubscribed", () => {
  const media = Object.assign(new EventTarget(), { matches: false })
  const matchMedia = vi.fn(() => media)
  const root = { dataset: boot("dark", false, null, true) }
  vi.stubGlobal("document", { documentElement: root })
  vi.stubGlobal("window", { matchMedia })
  expect(followSystemMode()).toBeUndefined()
  expect(matchMedia).not.toHaveBeenCalled()
  expect(root.dataset.mode).toBe("dark")

  root.dataset = boot("dark", true, "sample", true)
  const stop = followSystemMode()
  expect(matchMedia).toHaveBeenCalledWith(darkQuery)
  expect(root.dataset.mode).toBe("light")
  media.matches = true
  media.dispatchEvent(new Event("change"))
  expect(root.dataset.mode).toBe("dark")
  stop?.()
  media.matches = false
  media.dispatchEvent(new Event("change"))
  expect(root.dataset.mode).toBe("dark")
})
