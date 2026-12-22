import { preferencesPath } from "@easter-review-desk/contract/http/preferences/preferences"
import { themeConfig } from "@easter-review-desk/theme/config"
import { createThemePreference } from "@easter-review-desk/theme/runtime/theme-preference"
import { afterEach, expect, it, vi } from "vitest"
import { reduceDesk } from "./desk-reducer"
import type { DeskState } from "./types"
import { readPreferences, savePreferences } from "./preferences"
import {
  preferenceHandlers, saveThemeChange, themePreference, watchPreferenceChanges, webPreferences,
} from "./preferences/handlers"

afterEach(() => {
  themePreference.dispose()
  vi.unstubAllGlobals()
  vi.doUnmock("@easter-review-desk/contract/http/preferences/fields")
  vi.resetModules()
})

function openPage() {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  }
  const media = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal("document", { documentElement: { dataset: {} } })
  vi.stubGlobal("window", Object.assign(new EventTarget(), { matchMedia: () => media }))
  vi.stubGlobal("localStorage", storage)
  return values
}

function pendingResponse(mode: string, status = 200) {
  let release: (response: Response) => void
  const promise = new Promise<Response>(resolve => { release = resolve })
  return { promise, finish: () => { release(Response.json({ theme: null, mode }, { status })) } }
}

for (const first of ["GET", "PATCH"]) {
  for (const gap of ["settled", "consecutive"]) {
    it(`keeps the confirmed mode when another tab opens during a save (${first} first, ${gap})`, async () => {
      const values = openPage()
      themePreference.apply({ theme: null, mode: "dark" })
      const patch = pendingResponse("light")
      const get = pendingResponse("dark")
      const fetch = vi.fn().mockReturnValueOnce(patch.promise).mockReturnValueOnce(get.promise)
        .mockResolvedValueOnce(Response.json({ theme: null, mode: "light" }))
      vi.stubGlobal("fetch", fetch)
      const writing = saveThemeChange({ mode: "light" })
      expect(values.get(themeConfig.modeStorageKey)).toBe("light")
      const opening = createThemePreference("system", "web")
      const changes = watchPreferenceChanges()
      try {
        const reading = readPreferences().then(result => { opening.apply(changes.current(result)) })
        if (first === "GET") {
          get.finish()
          if (gap === "settled") await reading
          patch.finish()
        } else {
          patch.finish()
          if (gap === "settled") await writing
          get.finish()
        }
        await reading
        expect(await writing).toBe(true)
        expect(values.get(themeConfig.modeStorageKey)).toBe("light")
        expect(fetch).toHaveBeenCalledTimes(first === "GET" ? 3 : 2)
      } finally {
        changes.dispose()
        opening.dispose()
      }
    })
  }
}

it("drops a prior account's answer even when neither cache key existed", () => {
  const values = openPage()
  const changes = watchPreferenceChanges()
  try {
    webPreferences.clear()
    expect(changes.current({ theme: "klasszikus", mode: "dark" })).toBeUndefined()
    expect(values.has(themeConfig.storageKey)).toBe(false)
    expect(values.has(themeConfig.modeStorageKey)).toBe(false)
  } finally {
    changes.dispose()
  }
})

it("recovers a malformed revision and ignores only a confirmed field", async () => {
  const values = openPage()
  values.set(themeConfig.preferenceRevisionKey, "broken")
  const changes = watchPreferenceChanges()
  try {
    const previous = { theme: "eggproject", mode: "dark" } as const
    expect(changes.current(previous)).toEqual(previous)
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ theme: "klasszikus", mode: "dark" })))
    expect(await saveThemeChange({ theme: "klasszikus" })).toBe(true)
    expect(changes.current(previous)).toEqual({ theme: null, mode: "dark" })
    expect(values.get(themeConfig.preferenceRevisionKey)).toBe(JSON.stringify({ account: 0, theme: 1, mode: 0 }))
  } finally {
    changes.dispose()
  }
})

it("a failed edit restores the cache without invalidating the pending read", async () => {
  const values = openPage()
  const previous = { theme: "klasszikus", mode: "dark" } as const
  themePreference.apply(previous)
  const changes = watchPreferenceChanges()
  try {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    expect(await saveThemeChange({ mode: "light" })).toBe(false)
    expect(changes.current(previous)).toEqual(previous)
    expect(values.get(themeConfig.modeStorageKey)).toBe("dark")
    expect(values.has(themeConfig.preferenceRevisionKey)).toBe(false)
  } finally {
    changes.dispose()
  }
})

it("a late failed PATCH cannot roll back the same mode confirmed in another tab", async () => {
  const values = openPage()
  vi.resetModules()
  const second = await import("./preferences/handlers")
  try {
    const previous = { theme: null, mode: "dark" } as const
    themePreference.apply(previous)
    second.themePreference.apply(previous)
    const failed = pendingResponse("light", 503)
    vi.stubGlobal("fetch", vi.fn().mockReturnValueOnce(failed.promise)
      .mockResolvedValueOnce(Response.json({ theme: null, mode: "light" })))
    const first = saveThemeChange({ mode: "light" })
    expect(values.get(themeConfig.modeStorageKey)).toBe("light")
    expect(await second.saveThemeChange({ mode: "light" })).toBe(true)
    failed.finish()
    expect(await first).toBe(false)
    expect(values.get(themeConfig.modeStorageKey)).toBe("light")
    expect(themePreference.getSnapshot().mode).toBe("light")
    expect(second.themePreference.getSnapshot().mode).toBe("light")
  } finally {
    second.themePreference.dispose()
  }
})

for (const previousMode of [null, "system"] as const) {
  for (const firstFailure of ["first", "second"]) {
    it(`restores ${previousMode ?? "no mode"} after two failed edits (${firstFailure} tab fails first)`, async () => {
      const values = openPage()
      vi.resetModules()
      const second = await import("./preferences/handlers")
      const stored = (key: string) => Object.assign(new Event("storage"), {
        key, storageArea: localStorage, oldValue: null, newValue: values.get(key) ?? null,
        url: "", initStorageEvent: vi.fn(),
      })
      const previous = { theme: "klasszikus", mode: null }
      try {
        themePreference.apply(previous)
        second.themePreference.apply(previous)
        const fetch = vi.fn()
        vi.stubGlobal("fetch", fetch)
        if (previousMode) {
          fetch.mockResolvedValueOnce(Response.json({ ...previous, mode: previousMode }))
          expect(await saveThemeChange({ mode: previousMode })).toBe(true)
          second.themePreference.followStorage(stored(themeConfig.modeStorageKey))
          second.themePreference.followStorage(stored(themeConfig.preferenceRevisionKey))
        }
        const dark = pendingResponse("dark", 503)
        const light = pendingResponse("light", 503)
        fetch.mockReturnValueOnce(dark.promise).mockReturnValueOnce(light.promise)
        const firstSave = saveThemeChange({ mode: "dark" })
        second.themePreference.followStorage(stored(themeConfig.modeStorageKey))
        expect(second.themePreference.getSnapshot().mode).toBe("dark")
        const secondSave = second.saveThemeChange({ mode: "light" })
        themePreference.followStorage(stored(themeConfig.modeStorageKey))
        expect(themePreference.getSnapshot().mode).toBe("light")
        if (firstFailure === "first") {
          dark.finish()
          expect(await firstSave).toBe(false)
        }
        light.finish()
        expect(await secondSave).toBe(false)
        themePreference.followStorage(stored(themeConfig.modeStorageKey))
        if (firstFailure === "second") {
          dark.finish()
          expect(await firstSave).toBe(false)
        }
        expect(localStorage.getItem(themeConfig.modeStorageKey)).toBe(previousMode)
        expect(localStorage.getItem(themeConfig.storageKey)).toBe(previous.theme)
        const expected = { ...previous, mode: "system" }
        expect(themePreference.getSnapshot()).toEqual(expected)
        expect(second.themePreference.getSnapshot()).toEqual(expected)
      } finally {
        second.themePreference.dispose()
      }
    })
  }
}

for (const failure of ["QuotaExceededError", "SecurityError"]) {
  it(`signals a confirmed edit and account change despite ${failure}`, async () => {
    openPage()
    const fail = () => { throw new DOMException("Storage unavailable", failure) }
    vi.stubGlobal("localStorage", {
      getItem: failure === "SecurityError" ? fail : () => null,
      setItem: fail,
      removeItem: failure === "SecurityError" ? fail : vi.fn(),
    })
    // A separate observer could receive the message before the pending read.
    const receivers: BroadcastChannel[] = []
    vi.stubGlobal("BroadcastChannel", class extends BroadcastChannel {
      constructor(name: string) {
        super(name)
        receivers.push(this)
      }
    })
    const changes = watchPreferenceChanges()
    function notification() {
      const receiver = receivers[0]
      if (!receiver) throw new Error("Missing fallback receiver")
      return new Promise<unknown>(resolve => {
        receiver.addEventListener("message", ({ data }: MessageEvent<unknown>) => { resolve(data) }, { once: true })
      })
    }
    try {
      const previous = { theme: "klasszikus", mode: "dark" } as const
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...previous, mode: "light" })))
      const saved = notification()
      expect(await saveThemeChange({ mode: "light" })).toBe(true)
      expect(await saved).toBe(themeConfig.modeStorageKey)
      expect(themePreference.getSnapshot().mode).toBe("light")
      expect(changes.current(previous)).toEqual({ theme: previous.theme, mode: null })
      const switched = notification()
      webPreferences.clear()
      expect(await switched).toBeNull()
      expect(changes.current(previous)).toBeUndefined()
    } finally {
      changes.dispose()
    }
  })
}

it("leaves the Desk state untouched on the preference notification", () => {
  const state: DeskState = {
    reviews: [], decisions: [], submissions: [], sessions: [], issues: [],
    now: "2026-01-01T00:00:00Z", screen: { name: "inbox" },
  }
  expect(reduceDesk(state, { kind: "preferences" })).toBe(state)
})

const options = { credentials: "same-origin", redirect: "error" }

it("reads the complete preferences and only sends the changed field on a session write", async () => {
  const saved = { theme: "klasszikus", mode: "light" }
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...saved, mode: null }))
    .mockResolvedValueOnce(Response.json(saved))
  vi.stubGlobal("fetch", fetch)
  expect(await readPreferences()).toEqual({ ...saved, mode: null })
  expect(await savePreferences({ mode: "light" })).toEqual(saved)
  expect(fetch.mock.calls).toEqual([
    [preferencesPath, { ...options, method: "GET" }],
    [preferencesPath, {
      ...options, method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "light" }),
    }],
  ])
})

it("treats malformed data, request errors and refused reads and writes as failures", async () => {
  for (const request of [readPreferences, () => savePreferences({ theme: "klasszikus" })]) {
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    for (const response of [
      Response.json({ theme: null }),
      Response.json({ theme: null, mode: null, language: "hu" }),
      Response.json({ theme: null, mode: "auto" }),
      new Response("broken"),
      Response.json({ theme: null, mode: null }, { status: 401 }),
      Response.json({ theme: null, mode: null }, { status: 500 }),
    ]) {
      fetch.mockResolvedValueOnce(response)
      expect(await request()).toBeUndefined()
    }
    fetch.mockRejectedValueOnce(new TypeError("offline"))
    expect(await request()).toBeUndefined()
  }
})

it("passes a schema-only key through GET and PATCH, and clears all registered caches together", async () => {
  openPage()
  vi.resetModules()
  vi.doMock("@easter-review-desk/contract/http/preferences/fields", async original => {
    const fields = await original<typeof import("@easter-review-desk/contract/http/preferences/fields")>()
    const { Schema } = await import("effect")
    return { ...fields, preferenceFields: { ...fields.preferenceFields, language: Schema.Literals(["hu", "en"]) } }
  })
  const client = await import("./preferences")
  const { isPreferencesPatch } = await import("@easter-review-desk/contract/http/preferences/preferences")
  const received = { theme: null, mode: "system", language: "hu" }
  const updated = { ...received, language: "en" }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(received)).mockResolvedValueOnce(Response.json(updated))
  vi.stubGlobal("fetch", fetch)
  const theme = { apply: vi.fn(), clear: vi.fn() }
  const language = { apply: vi.fn(), clear: vi.fn() }
  const handlers = preferenceHandlers(theme, language)
  handlers.apply(await client.readPreferences())
  const patch: unknown = { language: "en" }
  if (!isPreferencesPatch(patch)) throw new Error("Missing test preference in the patch schema")
  handlers.apply(await client.savePreferences(patch))
  expect(fetch).toHaveBeenLastCalledWith(preferencesPath, expect.objectContaining({ body: JSON.stringify(patch) }))
  handlers.clear()
  for (const handler of [theme, language]) {
    expect(handler.apply.mock.calls).toEqual([[received], [updated]])
    expect(handler.clear).toHaveBeenCalledOnce()
  }
})
