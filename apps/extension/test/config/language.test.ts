import { preferenceStorage } from "@easter-review-desk/chrome-integration/storage"
import { storageKey } from "@easter-review-desk/i18n/runtime"
import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import { keyConnection, saveDeskSettings } from "@/config/key.ts"
import { config } from "@/config/settings.ts"
import { followPagePreferences, followPreferences } from "@easter-review-desk/extension-sign-in/follow"
import { createLanguagePreference } from "@easter-review-desk/extension-sign-in/language"
import { fakeStorage } from "../support/fake-storage.ts"

afterEach(() => {
  vi.unstubAllGlobals()
})

function page() {
  const target = { title: "", documentElement: { lang: "", dataset: {} } }
  vi.stubGlobal("document", target)
  return target
}

function extensionStorage() {
  const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
  const onChanged = { addListener: listeners.add.bind(listeners), removeListener: listeners.delete.bind(listeners) }
  const storage = fakeStorage()
  const local = {
    get: vi.fn(storage.get.bind(storage)),
    set: vi.fn(storage.set.bind(storage)),
    remove: vi.fn<(key: string) => Promise<void>>().mockResolvedValue(undefined),
  }
  vi.stubGlobal("chrome", { storage: { local, onChanged } })
  function emit(changes: Record<string, chrome.storage.StorageChange>, area: string = config.storageArea) {
    for (const listener of listeners) listener(changes, area)
  }
  return { local, listeners, emit }
}

it("starts both pages in the cached language and follows only the local language key until disposal", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null })
  const { local, listeners, emit } = extensionStorage()
  await local.set({ [storageKey]: "en" })
  const options = page()
  const first = await followPagePreferences("options", keyConnection(local), preferenceStorage(config.storageArea))
  const panel = page()
  const second = await followPagePreferences("sidePanel", keyConnection(local), preferenceStorage(config.storageArea))
  try {
    expect(options).toMatchObject({ title: "Settings • Review Desk", documentElement: { lang: "en" } })
    expect(panel).toMatchObject({ title: "Marks • Review Desk", documentElement: { lang: "en" } })
    emit({ [storageKey]: { newValue: "hu" } }, "sync")
    emit({ other: { newValue: "hu" } })
    expect([options.documentElement.lang, panel.documentElement.lang]).toEqual(["en", "en"])
    emit({ [storageKey]: { newValue: "hu" } })
    expect(options).toMatchObject({ title: "Beállítások • Review Desk", documentElement: { lang: "hu" } })
    expect(panel).toMatchObject({ title: "Jelölések • Review Desk", documentElement: { lang: "hu" } })
    emit({ [storageKey]: { newValue: "en" } })
    expect([options.documentElement.lang, panel.documentElement.lang]).toEqual(["en", "en"])
    emit({ [storageKey]: { newValue: "bad" } })
    expect([options.documentElement.lang, panel.documentElement.lang]).toEqual(["hu", "hu"])
  } finally {
    first.dispose()
    second.dispose()
  }
  expect(listeners.size).toBe(0)
})

it("uses Hungarian with no valid or readable cache and keeps changes arriving during startup", async () => {
  const { local, emit } = extensionStorage()
  const target = page()
  local.get.mockResolvedValueOnce({}).mockResolvedValueOnce({ [storageKey]: "de" }).mockRejectedValueOnce(new Error())
  for (let index = 0; index < 3; index++) {
    target.documentElement.lang = ""
    const language = await createLanguagePreference("options", preferenceStorage(config.storageArea))
    language.dispose()
    expect(target.documentElement.lang).toBe("hu")
  }
  const pending = Promise.withResolvers<Record<string, unknown>>()
  local.get.mockReturnValueOnce(pending.promise)
  const startup = createLanguagePreference("sidePanel", preferenceStorage(config.storageArea))
  emit({ [storageKey]: { newValue: "en" } })
  pending.resolve({ [storageKey]: "hu" })
  const language = await startup
  language.dispose()
  expect(target).toMatchObject({ title: "Marks • Review Desk", documentElement: { lang: "en" } })
})

it("writes the valid server choice, waits for Chrome's event and keeps it across null and unavailable responses", async () => {
  const { local, emit } = extensionStorage()
  const target = page()
  await saveDeskSettings(local, "https://desk.example", "first")
  local.set.mockClear()
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ theme: null, mode: "light", language: "en" }))
    .mockResolvedValueOnce(Response.json({ theme: null, mode: null, language: null }))
    .mockRejectedValueOnce(new Error("offline"))
  const preferences = followPreferences(keyConnection(local), [await createLanguagePreference("sidePanel", preferenceStorage(config.storageArea))], fetchImpl)
  try {
    await preferences.refresh()
    expect(local.set).toHaveBeenCalledExactlyOnceWith({ [storageKey]: "en" })
    expect(target.documentElement.lang).toBe("hu")
    emit({ [storageKey]: { newValue: "en" } })
    await preferences.refresh()
    await preferences.refresh()
    expect(local.set).toHaveBeenCalledOnce()
    expect(local.remove).not.toHaveBeenCalled()
    expect(target.documentElement.lang).toBe("en")
  } finally {
    preferences.dispose()
  }
})

it("finishes an old write and clears it before any new account request, including a concurrent refresh", async () => {
  const { local, emit } = extensionStorage()
  const target = page()
  await saveDeskSettings(local, "https://desk.example", "first")
  const written = Promise.withResolvers<undefined>()
  const writing = Promise.withResolvers<undefined>()
  local.set.mockImplementationOnce(() => {
    writing.resolve(undefined)
    return written.promise
  })
  const removing = Promise.withResolvers<undefined>()
  const removed = Promise.withResolvers<undefined>()
  local.remove.mockImplementationOnce(() => {
    removing.resolve(undefined)
    return removed.promise
  })
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ theme: null, mode: "dark", language: "en" }))
    .mockResolvedValueOnce(Response.json({ theme: null, mode: null, language: null }))
  const preferences = followPreferences(keyConnection(local), [await createLanguagePreference("sidePanel", preferenceStorage(config.storageArea))], fetchImpl)
  try {
    const previous = preferences.refresh()
    await writing.promise
    await saveDeskSettings(local, "https://other.example", "second")
    const reset = preferences.reset()
    const newer = preferences.refresh()
    expect(local.remove).not.toHaveBeenCalled()
    written.resolve(undefined)
    emit({ [storageKey]: { newValue: "en" } })
    await removing.promise
    expect(local.remove).toHaveBeenCalledExactlyOnceWith(storageKey)
    expect(fetchImpl).toHaveBeenCalledOnce()
    emit({ [storageKey]: { oldValue: "en" } })
    removed.resolve(undefined)
    await Promise.all([previous, reset, newer])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(fetchImpl.mock.calls[1]?.[0]).toBe("https://other.example/api/preferences")
    expect(fetchImpl.mock.calls[1]?.[1]?.headers).toEqual({ "x-api-key": "second" })
    expect(target.documentElement.lang).toBe("hu")
  } finally {
    preferences.dispose()
  }
})

it("applies the current choice on this page even if the storage write or removal fails", async () => {
  const { local } = extensionStorage()
  const target = page()
  local.set.mockRejectedValueOnce(new Error())
  local.remove.mockRejectedValueOnce(new Error())
  const language = await createLanguagePreference("options", preferenceStorage(config.storageArea))
  try {
    await language.apply({ theme: null, mode: null, language: "en" })
    expect(target.documentElement.lang).toBe("en")
    await language.clear()
    expect(target.documentElement.lang).toBe("hu")
    await language.apply({ theme: null, mode: null, language: "en" })
    expect(target.documentElement.lang).toBe("en")
  } finally {
    language.dispose()
  }
})

it("clears the in-memory choice even if the failed write left no key to remove", async () => {
  const { local } = extensionStorage()
  const target = page()
  local.set.mockRejectedValueOnce(new Error())
  const language = await createLanguagePreference("sidePanel", preferenceStorage(config.storageArea))
  try {
    await language.apply({ theme: null, mode: "light", language: "en" })
    expect(target.documentElement.lang).toBe("en")
    await language.clear()
    expect(target.documentElement.lang).toBe("hu")
  } finally {
    language.dispose()
  }
})
