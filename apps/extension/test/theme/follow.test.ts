import { expect, it, vi } from "@effect/vitest"
import { keyConnection, saveDeskSettings } from "@/config/key.ts"
import { followPreferences } from "@easter-review-desk/extension-sign-in/follow"
import { fakeStorage } from "../support/fake-storage.ts"

it("applies only the most recent request even when the previous response arrives last", async () => {
  const storage = fakeStorage()
  await saveDeskSettings(storage, "https://desk.example", "first")
  const handler = { apply: vi.fn(), clear: vi.fn(), dispose: vi.fn() }
  const pending = Promise.withResolvers<Response>()
  const started = Promise.withResolvers<undefined>()
  const latest = { theme: "eggproject", mode: "light", language: "en" }
  const fetchImpl = vi.fn<typeof fetch>().mockImplementationOnce(() => {
    started.resolve(undefined)
    return pending.promise
  }).mockResolvedValueOnce(Response.json(latest))
  const preferences = followPreferences(keyConnection(storage), [handler], fetchImpl)
  try {
    expect(handler.apply).toHaveBeenCalledExactlyOnceWith(undefined)
    const previous = preferences.refresh()
    await started.promise
    await preferences.refresh()
    pending.resolve(Response.json({ theme: "klasszikus", mode: "dark", language: "hu" }))
    await previous
    expect(handler.apply.mock.calls).toEqual([[undefined], [latest]])
    expect(handler.clear).not.toHaveBeenCalled()
  } finally {
    preferences.dispose()
  }
  expect(handler.dispose).toHaveBeenCalledOnce()
})

it("clears every setting before reading a new identity and ignores responses after disposal", async () => {
  const storage = fakeStorage()
  const address = "https://desk.example"
  await saveDeskSettings(storage, address, "first")
  const first = { theme: "klasszikus", mode: "dark", language: "hu" }
  const pending = Promise.withResolvers<Response>()
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(first))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json(first, { status: 401 }))
    .mockImplementationOnce(() => pending.promise)
  const handlers = Array.from({ length: 2 }, () => ({ apply: vi.fn(), clear: vi.fn(), dispose: vi.fn() }))
  const preferences = followPreferences(keyConnection(storage), handlers, fetchImpl)
  await preferences.refresh()
  await preferences.refresh()
  await saveDeskSettings(storage, address, "second")
  await preferences.reset()
  expect(fetchImpl.mock.calls[2]?.[1]?.headers).toEqual({ "x-api-key": "second" })
  const reading = preferences.refresh()
  preferences.dispose()
  pending.resolve(Response.json({ theme: null, mode: null, language: null }))
  await reading
  for (const handler of handlers) {
    expect(handler.apply.mock.calls).toEqual([[undefined], [first]])
    expect(handler.clear).toHaveBeenCalledOnce()
    expect(handler.clear.mock.invocationCallOrder[0]).toBeLessThan(fetchImpl.mock.invocationCallOrder[2] ?? 0)
    expect(handler.dispose).toHaveBeenCalledOnce()
  }
})
