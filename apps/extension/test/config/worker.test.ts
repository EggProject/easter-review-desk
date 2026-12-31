import { expect, it, vi } from "@effect/vitest"
import { config } from "@/config/settings.ts"
import worker from "../../src/entrypoints/background.ts"
import { isInstallEvent } from "@easter-review-desk/chrome-integration/chrome-integration"

const script = {
  id: "review-desk-live-content",
  js: [config.liveScript],
  matches: [...config.matches],
  runAt: config.runAt,
  persistAcrossSessions: config.persistAcrossSessions,
}

it.each(["absent", "current", "stale"])("applies panel and script policy when registration is %s", async (state) => {
  const previous = state === "current" ? script : { ...script, persistAcrossSessions: !script.persistAcrossSessions }
  const registerContentScripts = vi.fn()
  const updateContentScripts = vi.fn()
  const setPanelBehavior = vi.fn()
  const events = new EventTarget()
  vi.stubGlobal("addEventListener", events.addEventListener.bind(events))
  vi.stubGlobal("chrome", {
    storage: { local: {} },
    sidePanel: { setPanelBehavior },
    runtime: { onMessage: { addListener: vi.fn() } },
    scripting: {
      getRegisteredContentScripts: () => Promise.resolve(state === "absent" ? [] : [previous]),
      registerContentScripts,
      updateContentScripts,
    },
  })
  try {
    worker.main()
    const waitUntil = vi.fn<(ready: Promise<void>) => void>()
    events.dispatchEvent(Object.assign(new Event("install"), { waitUntil }))
    expect(waitUntil).toHaveBeenCalledOnce()
    await waitUntil.mock.calls[0]?.[0]
    expect(setPanelBehavior).toHaveBeenCalledExactlyOnceWith({ openPanelOnActionClick: config.openPanelOnActionClick })
    expect(registerContentScripts.mock.calls).toEqual(state === "absent" ? [[[script]]] : [])
    expect(updateContentScripts.mock.calls).toEqual(state === "stale" ? [[[script]]] : [])
  } finally {
    vi.unstubAllGlobals()
  }
})

it("only extends installation for an event with callable waitUntil", () => {
  const event = new Event("install")
  expect(isInstallEvent(event)).toBe(false)
  expect(isInstallEvent(Object.assign(event, { waitUntil: 1 }))).toBe(false)
  expect(isInstallEvent(Object.assign(event, { waitUntil: vi.fn() }))).toBe(true)
})
