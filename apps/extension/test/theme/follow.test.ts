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
    // The connection and its first snapshot each need a successful GET.
    expect(fetchImpl.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)
    expect(fetchImpl.mock.calls[1]?.[1]?.signal?.aborted).toBe(false)
    pending.resolve(Response.json({ theme: "klasszikus", mode: "dark", language: "hu" }))
    await previous
    expect(handler.apply.mock.calls).toEqual([[undefined], [latest]])
    expect(handler.clear).not.toHaveBeenCalled()
  } finally {
    preferences.dispose()
  }
  expect(fetchImpl.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  expect(fetchImpl.mock.calls[1]?.[1]?.signal?.aborted).toBe(true)
  expect(handler.dispose).toHaveBeenCalledOnce()
})

it("clears every setting before reading a new identity and ignores responses after disposal", async () => {
  const storage = fakeStorage()
  const address = "https://desk.example"
  await saveDeskSettings(storage, address, "first")
  const started = Promise.withResolvers<undefined>()
  const first = { theme: "klasszikus", mode: "dark", language: "hu" }
  const pending = Promise.withResolvers<Response>()
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(first))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json(first, { status: 401 }))
    .mockImplementationOnce(() => {
      started.resolve(undefined)
      return pending.promise
    })
  const handlers = Array.from({ length: 2 }, () => ({ apply: vi.fn(), clear: vi.fn(), dispose: vi.fn() }))
  const preferences = followPreferences(keyConnection(storage), handlers, fetchImpl)
  await preferences.refresh()
  await preferences.refresh()
  await saveDeskSettings(storage, address, "second")
  await preferences.reset()
  expect(fetchImpl.mock.calls[1]?.[1]?.signal?.aborted).toBe(true)
  expect(fetchImpl.mock.calls[2]?.[1]?.signal?.aborted).toBe(false)
  expect(fetchImpl.mock.calls[2]?.[1]?.headers).toEqual({ "x-api-key": "second" })
  const reading = preferences.refresh()
  await started.promise
  preferences.dispose()
  pending.resolve(Response.json({ theme: null, mode: null, language: null }))
  await reading
  expect(fetchImpl.mock.calls[3]?.[1]?.signal?.aborted).toBe(true)
  for (const handler of handlers) {
    expect(handler.apply.mock.calls).toEqual([[undefined], [first]])
    expect(handler.clear).toHaveBeenCalledOnce()
    expect(handler.clear.mock.invocationCallOrder[0]).toBeLessThan(fetchImpl.mock.invocationCallOrder[2] ?? 0)
    expect(handler.dispose).toHaveBeenCalledOnce()
  }
})

it("starts no request when the connection finishes loading after disposal", async () => {
  const storage = fakeStorage()
  await saveDeskSettings(storage, "https://desk.example", "first")
  const handler = { apply: vi.fn(), clear: vi.fn(), dispose: vi.fn() }
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }))
  const preferences = followPreferences(keyConnection(storage), [handler], fetchImpl)
  const reading = preferences.refresh()
  preferences.dispose()
  await reading
  await preferences.refresh()
  await preferences.reset()
  expect(fetchImpl).not.toHaveBeenCalled()
  expect(handler.clear).not.toHaveBeenCalled()
  expect(handler.apply).toHaveBeenCalledExactlyOnceWith(undefined)
})

it("reads only the new Desk after a reset and refresh overtake the original address lookup", async () => {
  const storage = fakeStorage()
  await saveDeskSettings(storage, "https://first.example", "first")
  const release = Promise.withResolvers<undefined>()
  const get = vi.fn(storage.get.bind(storage)).mockImplementationOnce(async key => {
    const saved = await storage.get(key)
    await release.promise
    return saved
  })
  const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }))
  const preferences = followPreferences(keyConnection({ get }), [], fetchImpl)
  try {
    const previous = preferences.refresh()
    await saveDeskSettings(storage, "https://second.example", "second")
    await Promise.all([preferences.reset(), preferences.refresh()])
    release.resolve(undefined)
    await previous
    expect(fetchImpl).toHaveBeenCalledOnce()
    expect(fetchImpl.mock.calls[0]?.[0]).toBe("https://second.example/api/preferences")
    expect(fetchImpl.mock.calls[0]?.[1]?.headers).toEqual({ "x-api-key": "second" })
  } finally {
    release.resolve(undefined)
    preferences.dispose()
  }
})
