import { expect, it, vi } from "@effect/vitest"
import { afterEach } from "vitest"
import { config } from "@/config/settings.ts"
import { keyConnection, saveDeskSettings } from "@/config/key.ts"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import { observeDeskChoices } from "@easter-review-desk/tab-drafts/observe"
import type { DeskChoices } from "@easter-review-desk/tab-drafts/snapshot"
import { fakeStorage } from "../../support/fake-storage.ts"

afterEach(() => { vi.unstubAllGlobals() })

function setup() {
  const storage = fakeStorage()
  const listeners = new Set<(changes: Record<string, chrome.storage.StorageChange>, area: string) => void>()
  const onChanged = { addListener: listeners.add.bind(listeners), removeListener: listeners.delete.bind(listeners) }
  vi.stubGlobal("chrome", { storage: { local: storage, onChanged } })
  const fetchImpl = vi.fn<typeof fetch>()
  vi.stubGlobal("fetch", fetchImpl)
  function change(name: string, area = "local") {
    for (const listener of listeners) listener({ [name]: {} }, area)
  }
  return { storage, fetchImpl, listeners, change }
}

it("receives choices after an address is saved and its rejected key is replaced without reopening", async () => {
  const { storage, fetchImpl, listeners, change } = setup()
  const missing = Promise.withResolvers<DeskFailure>()
  const rejected = Promise.withResolvers<DeskFailure>()
  const received = Promise.withResolvers<DeskChoices>()
  const onError = vi.fn().mockImplementationOnce(missing.resolve).mockImplementationOnce(rejected.resolve)
  const onReset = vi.fn()
  const address = "https://desk.example"
  const activeKey = config.apiKeyPrefix + address
  const snapshot = {
    kind: "snapshot",
    state: { reviews: [], decisions: [], submissions: [], sessions: [{ id: "current", folder: "" }], issues: [] },
  }
  fetchImpl.mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockImplementationOnce((_, options) => Promise.resolve(new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(snapshot)}\n\n`))
        options?.signal?.addEventListener("abort", () => { controller.close() })
      },
    }))))

  const stop = observeDeskChoices(keyConnection(storage), { onError, onReset, onChoices: received.resolve })
  try {
    expect(await missing.promise).toStrictEqual({ _tag: "MissingDeskAddress" })
    expect(fetchImpl).not.toHaveBeenCalled()
    await saveDeskSettings(storage, address + "/path", "revoked")
    change(config.addressKey)
    expect(await rejected.promise).toStrictEqual({ _tag: "Unauthorized" })
    expect(onReset).toHaveBeenCalledTimes(1)
    change(config.addressKey, "sync")
    change(config.apiKeyPrefix + "https://other.example")
    change("other")
    expect(onReset).toHaveBeenCalledTimes(1)
    await storage.set({ [activeKey]: "replacement" })
    change(activeKey)
    expect(await received.promise).toEqual({ sessions: ["current"], issues: [] })
    expect(onReset).toHaveBeenCalledTimes(2)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(fetchImpl.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    expect(fetchImpl.mock.calls[1]?.[0]).toBe("https://desk.example/api/events")
    expect(fetchImpl.mock.calls[1]?.[1]?.headers).toMatchObject({ "x-api-key": "replacement" })
    expect(fetchImpl.mock.calls[1]?.[1]?.signal?.aborted).toBe(false)
  } finally {
    stop()
  }
  expect(fetchImpl.mock.calls[1]?.[1]?.signal?.aborted).toBe(true)
  expect(listeners.size).toBe(0)
  expect(onError).toHaveBeenCalledTimes(2)
})

it("aborts an in-flight connection and ignores the old server after an address change", async () => {
  const { storage, fetchImpl, change } = setup()
  await saveDeskSettings(storage, "https://first.example", "first")
  const started = Promise.withResolvers<AbortSignal>()
  const previous = Promise.withResolvers<Response>()
  const rejected = Promise.withResolvers<DeskFailure>()
  const onError = vi.fn(rejected.resolve)
  const onChoices = vi.fn()
  fetchImpl.mockImplementationOnce((_, options) => {
    if (!options?.signal) throw new Error("Missing HTTP request cancellation signal")
    started.resolve(options.signal)
    return previous.promise
  }).mockResolvedValueOnce(new Response(null, { status: 401 }))
  const stop = observeDeskChoices(keyConnection(storage), { onError, onChoices, onReset: vi.fn() })
  try {
    const firstRequest = await started.promise
    expect(firstRequest.aborted).toBe(false)
    await saveDeskSettings(storage, "https://second.example", "second")
    change(config.addressKey)
    expect(firstRequest.aborted).toBe(true)
    previous.reject(new Error("first server disconnected"))
    expect(await rejected.promise).toStrictEqual({ _tag: "Unauthorized" })
    expect(fetchImpl.mock.calls[1]?.[0]).toBe("https://second.example/api/events")
    expect(fetchImpl.mock.calls[1]?.[1]?.headers).toMatchObject({ "x-api-key": "second" })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onChoices).not.toHaveBeenCalled()
  } finally {
    stop()
  }
})
