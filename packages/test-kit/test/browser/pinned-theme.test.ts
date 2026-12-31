import { afterEach, beforeEach, expect, it } from "@effect/vitest"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { vi } from "vitest"
import { config } from "@easter-review-desk/browser-harness/config"
import { pinChrome, pinTheme } from "@easter-review-desk/browser-harness/browser/pinned-theme"

const playwright = vi.hoisted(() => ({ fixtures: new Array<unknown>() }))

vi.mock("@playwright/test", () => ({
  test: { extend: (fixtures: unknown) => { playwright.fixtures.push(fixtures); return fixtures } },
}))

interface Entry { readonly key: string, readonly id: string }

const storage = { setItem: vi.fn<(key: string, value: string) => void>() }
const pinned = { key: themeConfig.storageKey, id: config.pinnedTheme }

function initScripts(calls: string[]) {
  return vi.fn((script: (entry: Entry) => void, entry: Entry) => {
    calls.push("init")
    script(entry)
    return Promise.resolve()
  })
}

beforeEach(() => {
  vi.stubGlobal("localStorage", storage)
  vi.stubGlobal("origin", "http://desk.test")
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it("pins a registered theme", () => {
  expect(config.pinnedTheme).toBe("eggproject")
  expect(themeConfig.themes.map(({ id }) => id)).toEqual([config.pinnedTheme])
})

it("selects the pinned theme in the context fixture before the test uses it", async () => {
  const [fixtures] = playwright.fixtures
  if (typeof fixtures !== "object" || fixtures === null || !("context" in fixtures) || typeof fixtures.context !== "function") {
    throw new Error("Missing the context fixture override")
  }
  const calls: string[] = []
  const context = { addInitScript: initScripts(calls) }
  const use = vi.fn((given: unknown) => { calls.push("use"); expect(given).toBe(context); return Promise.resolve() })
  await Reflect.apply(fixtures.context, undefined, [{ context }, use])
  expect(calls).toEqual(["init", "use"])
  expect(context.addInitScript.mock.calls[0]?.[1]).toEqual(pinned)
  expect(storage.setItem).toHaveBeenCalledExactlyOnceWith(pinned.key, pinned.id)
})

it("selects the pinned theme in a context or page the suite creates", async () => {
  const addInitScript = initScripts([])
  await pinTheme({ addInitScript })
  expect(addInitScript).toHaveBeenCalledOnce()
  expect(addInitScript.mock.calls[0]?.[1]).toEqual(pinned)
})

it("selects the pinned theme in the web pages and the extension origin of a Chrome with the extension", async () => {
  const calls: string[] = []
  const page = {
    goto: vi.fn((url: string) => { calls.push(url); return Promise.resolve(null) }),
    evaluate: vi.fn((script: (entry: Entry) => void, entry: Entry) => { calls.push("store"); script(entry); return Promise.resolve() }),
    close: vi.fn(() => { calls.push("close"); return Promise.resolve() }),
  }
  const context = { addInitScript: initScripts(calls), newPage: vi.fn(() => Promise.resolve(page)) }
  await pinChrome({ context, extensionId: "abc" })
  expect(calls).toEqual(["init", "chrome-extension://abc/options.html", "store", "close"])
  expect(context.addInitScript.mock.calls[0]?.[1]).toEqual(pinned)
  expect(page.evaluate.mock.calls[0]?.[1]).toEqual(pinned)
  expect(storage.setItem.mock.calls).toEqual([[pinned.key, pinned.id], [pinned.key, pinned.id]])
})
