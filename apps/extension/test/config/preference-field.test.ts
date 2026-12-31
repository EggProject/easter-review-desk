import { expect, it } from "@effect/vitest"
import { afterEach, vi } from "vitest"
import { keyConnection, saveDeskSettings } from "@/config/key.ts"
import { config } from "@/config/settings.ts"
import { observeDeskChoices } from "@easter-review-desk/tab-drafts/observe"
import { followPreferences } from "@easter-review-desk/extension-sign-in/follow"
import { fakeStorage } from "../support/fake-storage.ts"

vi.mock(import("@easter-review-desk/http-contract/preferences/fields"), async importOriginal => {
  const fields = await importOriginal()
  const { Schema } = await import("effect")
  return { ...fields, preferenceFields: { ...fields.preferenceFields, density: Schema.Literals(["normal", "compact"]) } }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.doUnmock("@easter-review-desk/http-contract/preferences/fields")
})

it("delivers an added contract field to registered handlers and clears it on a Chrome key change", async () => {
  const storage = fakeStorage()
  const address = "https://desk.example"
  await saveDeskSettings(storage, address, "first")
  const changes = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
  const onChanged = { addListener: changes.add.bind(changes), removeListener: changes.delete.bind(changes) }
  vi.stubGlobal("chrome", { storage: { local: storage, onChanged } })
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(new Response(null, { status: 401 }))))
  const first = { theme: null, mode: null, language: "hu", density: "normal" }
  const next = { ...first, language: "en", density: "compact" }
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(first)).mockResolvedValueOnce(Response.json(next))
  const loaded = Promise.withResolvers<undefined>()
  const changed = Promise.withResolvers<undefined>()
  const apply = vi.fn().mockImplementationOnce(() => undefined)
    .mockImplementationOnce(() => { loaded.resolve(undefined) })
    .mockImplementationOnce(() => { changed.resolve(undefined) })
  const handler = { apply, clear: vi.fn(), dispose: vi.fn() }
  const stop = observeDeskChoices(keyConnection(storage), { preferences: followPreferences(keyConnection(storage), [handler], fetchImpl) })
  try {
    await loaded.promise
    expect(apply).toHaveBeenLastCalledWith(first)
    await saveDeskSettings(storage, address, "second")
    for (const listener of changes) listener({ [config.apiKeyPrefix + address]: {} }, "local")
    expect(handler.clear).toHaveBeenCalledOnce()
    await changed.promise
    expect(apply).toHaveBeenLastCalledWith(next)
  } finally {
    stop()
  }
  expect(changes.size).toBe(0)
  expect(handler.dispose).toHaveBeenCalledOnce()
})
